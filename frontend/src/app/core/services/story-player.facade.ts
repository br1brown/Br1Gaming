import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { ApiError } from '../engine/services/base-api.service';
import { CookieConsentService } from '../engine/services/cookie-consent.service';
import { StorySnapshotDto, StoryTimelineItem } from '../dto/story.dto';

/** Punto di ripristino di una storia salvato nel cookie `storyPlayerState`. */
interface SavedStoryState {
    sceneId: string | null;
    stats: Record<string, number> | null;
}

/** Firma unica del passo di gioco: sceneId e choiceId opzionali decidono start / resume / choose. */
type PlayFn = (sceneId?: string, choiceId?: string, stats?: Record<string, number>) => Promise<StorySnapshotDto>;

@Injectable({ providedIn: 'root' })
export class StoryPlayerFacade {
    private readonly api = inject(ApiService);
    private readonly cookies = inject(CookieConsentService);

    /** maxAge cookie: 1 anno. */
    private static readonly MAX_AGE = 60 * 60 * 24 * 365;
    /** Chiave Web Storage delle timeline (parte voluminosa del salvataggio, fuori dai 4KB del cookie).
     *  Censita in CONSENT_MAP con `storage:'local'` + `valueType:'json'` → in policy, gated dal
     *  consenso e pulita alla revoca. Letta/scritta SOLO via l'API unificata del CookieConsentService
     *  (set/get/remove), mai localStorage diretto (lo vieta anche la regola ESLint no-restricted-globals). */
    private static readonly TIMELINE_KEY = 'storyPlayerTimeline';

    readonly snapshot = signal<StorySnapshotDto | null>(null);
    readonly timeline = signal<StoryTimelineItem[]>([]);
    readonly title = signal<string>('');
    readonly loading = signal(false);
    readonly error = signal<string | null>(null);
    /** Finali già visti della storia corrente (sceneId), da `storieFinaliVisti`. */
    readonly finaliVisti = signal<string[]>([]);

    private playFn!: PlayFn;
    private currentSlug = '';

    /** Avvia (o riprende) la storia con questo slug — un solo componente/rotta per tutte le storie
     *  (`/avventura/:slug`), niente più un init per storia. */
    init(slug: string): Promise<void> {
        return this.initWithPlay(slug, (s, c, st) => this.api.playStory(slug, s, c, st));
    }

    // ── Operazioni di gioco ───────────────────────────────────────────

    async choose(choiceId: string): Promise<void> {
        const current = this.snapshot();
        if (!current) return;

        const chosenChoice = current.choices.find(c => c.id === choiceId);

        this.loading.set(true);
        this.error.set(null);

        try {
            const next = await this.play(current.sceneId, choiceId, current.stats);

            const newItems: StoryTimelineItem[] = [];

            if (chosenChoice) {
                newItems.push({ type: 'choice', text: chosenChoice.text });
            }
            if (next.consequences) {
                newItems.push({ type: 'consequence', text: next.consequences });
            }
            if (next.isEnding) {
                newItems.push({ type: 'ending', sceneId: next.sceneId, text: next.sceneText, title: next.endingTitle, imageId: next.endingImageId });
            } else {
                newItems.push({ type: 'scene', sceneId: next.sceneId, text: next.sceneText });
            }

            const updatedTimeline = [...this.timeline(), ...newItems];
            this.timeline.set(updatedTimeline);
            const state = this.getStoryState(this.currentSlug);
            this.saveStoryState(this.currentSlug, state.sceneId, state.stats, updatedTimeline);
            this.applySnapshot(next);
        } catch {
            this.error.set('Errore nella scelta.');
        } finally {
            this.loading.set(false);
        }
    }

    async restart(): Promise<void> {
        this.clearStoryState(this.currentSlug);
        this.loading.set(true);
        this.error.set(null);
        this.timeline.set([]);

        try {
            const snap = await this.play();
            this.applySnapshot(snap);
        } catch {
            this.error.set('Errore nel riavvio.');
        } finally {
            this.loading.set(false);
        }
    }

    // ── Implementazione init ──────────────────────────────────────────

    private async initWithPlay(slug: string, play: PlayFn): Promise<void> {
        this.currentSlug = slug;
        this.playFn = play;

        this.snapshot.set(null);
        this.timeline.set([]);
        this.finaliVisti.set(this.readFinali()[slug] ?? []);
        this.loading.set(true);
        this.error.set(null);

        try {
            const state = this.getStoryState(slug);
            const savedSceneId = state.sceneId;
            const savedStats = state.stats;

            if (savedSceneId && savedStats) {
                try {
                    // Resume: sceneId presente, nessun choiceId
                    const snap = await this.play(savedSceneId, undefined, savedStats);
                    const savedTimeline = state.timeline;
                    if (savedTimeline && savedTimeline.length > 0) {
                        this.timeline.set(savedTimeline);
                    }
                    this.applySnapshot(snap);
                    return;
                } catch {
                    this.clearStoryState(slug);
                }
            }

            // Start: nessun parametro → stats vuote → prima esecuzione
            const snap = await this.play();
            this.applySnapshot(snap);
        } catch (error) {
            if (error instanceof ApiError && error.status === 404) {
                throw error;
            }
            this.error.set('Errore nel caricamento della storia.');
        } finally {
            this.loading.set(false);
        }
    }

    // Passo di gioco sulla storia corrente, delegato alla PlayFn scelta dall'init nominato.
    private play(sceneId?: string, choiceId?: string, stats?: Record<string, number>): Promise<StorySnapshotDto> {
        return this.playFn(sceneId, choiceId, stats);
    }

    // ── Stato interno ─────────────────────────────────────────────────

    private applySnapshot(snap: StorySnapshotDto): void {
        this.snapshot.set(snap);
        if (snap.isEnding) this.segnaFinale(snap.sceneId);
        if (snap.storyTitle) this.title.set(snap.storyTitle);
        const state = this.getStoryState(this.currentSlug);
        this.saveStoryState(this.currentSlug, snap.sceneId, snap.stats ?? {}, state.timeline);

        if (this.timeline().length === 0) {
            if (snap.isEnding) {
                this.timeline.set([{ type: 'ending', sceneId: snap.sceneId, text: snap.sceneText, title: snap.endingTitle, imageId: snap.endingImageId }]);
            } else {
                this.timeline.set([{ type: 'scene', sceneId: snap.sceneId, text: snap.sceneText }]);
            }
        }
    }

    // ── Persistenza stato storia ─────────────────────────────────────
    //
    // Il punto di ripristino (sceneId + stats) è piccolo e va nel cookie
    // `storyPlayerState` (gated GDPR dal CookieConsentService, categoria Technical).
    // La `timeline` (storico scene) cresce con la partita e supererebbe il limite
    // ~4KB del cookie facendo fallire la scrittura in SILENZIO → resume che rolla
    // indietro. Per questo la timeline va in localStorage, sotto lo STESSO gate
    // tecnico (`technicalAccepted`) e con guardia SSR.

    /** Forma del punto di ripristino di una storia dentro il cookie `storyPlayerState`. */
    private static readonly EMPTY_STATE = { sceneId: null, stats: null } as SavedStoryState;

    private getStoryState(slug: string): { sceneId: string | null; stats: Record<string, number> | null; timeline: StoryTimelineItem[] | null } {
        // valueType 'json' nel registro: il servizio deserializza da sé (null se assente o corrotto).
        const all = this.cookies.get('storyPlayerState') as Record<string, SavedStoryState> | null;
        const story = all?.[slug] || StoryPlayerFacade.EMPTY_STATE;
        return { sceneId: story.sceneId ?? null, stats: story.stats ?? null, timeline: this.readTimeline(slug) };
    }

    private saveStoryState(slug: string, sceneId: string | null, stats: Record<string, number> | null, timeline: StoryTimelineItem[] | null): void {
        // Parte piccola e critica nel cookie (gated dal service).
        const all = (this.cookies.get('storyPlayerState') as Record<string, SavedStoryState> | null) ?? {};
        all[slug] = { sceneId, stats };
        this.cookies.set('storyPlayerState', all, StoryPlayerFacade.MAX_AGE);
        // Parte pesante in localStorage, stesso gate tecnico.
        this.writeTimeline(slug, timeline);
    }

    private clearStoryState(slug: string): void {
        const all = this.cookies.get('storyPlayerState') as Record<string, SavedStoryState> | null;
        if (all) {
            delete all[slug];
            if (Object.keys(all).length === 0) {
                this.cookies.remove('storyPlayerState');
            } else {
                this.cookies.set('storyPlayerState', all, StoryPlayerFacade.MAX_AGE);
            }
        }
        this.writeTimeline(slug, null);
    }

    // ── Finali visti (Web Storage, stesso gate tecnico) ──────────────
    // { slug: [sceneId…] }: piccolo, ma è un archivio permanente e non serve al server → Web Storage.
    // Senza consenso tecnico la scrittura è un no-op: il signal vale comunque per la visita corrente.

    private segnaFinale(sceneId: string): void {
        const visti = this.finaliVisti();
        if (visti.includes(sceneId)) return;
        const aggiornati = [...visti, sceneId];
        this.finaliVisti.set(aggiornati);
        const all = this.readFinali();
        all[this.currentSlug] = aggiornati;
        this.cookies.set('storieFinaliVisti', all);
    }

    private readFinali(): Record<string, string[]> {
        return (this.cookies.get('storieFinaliVisti') as Record<string, string[]> | null) ?? {};
    }

    // ── Timeline via API unificata del consenso (gated GDPR + in policy, SSR-safe) ──
    // Niente più localStorage diretto: lettura/scrittura passano da CookieConsentService.get/set/
    // remove, che instradano sul Web Storage (storage:'local' in CONSENT_MAP), gate-ano sul consenso
    // tecnico e serializzano via valueType:'json'. Quota/Safari privato: degradano in silenzio dentro.

    private readTimeline(slug: string): StoryTimelineItem[] | null {
        const all = this.cookies.get(StoryPlayerFacade.TIMELINE_KEY) as Record<string, StoryTimelineItem[]> | null;
        return all?.[slug] ?? null;
    }

    private writeTimeline(slug: string, timeline: StoryTimelineItem[] | null): void {
        // Il gate del consenso vive dentro set(): senza consenso tecnico è un no-op (privacy by default).
        const all = (this.cookies.get(StoryPlayerFacade.TIMELINE_KEY) as Record<string, StoryTimelineItem[]> | null) ?? {};
        if (timeline && timeline.length > 0) {
            all[slug] = timeline;
        } else {
            delete all[slug];
        }
        if (Object.keys(all).length === 0) {
            this.cookies.remove(StoryPlayerFacade.TIMELINE_KEY);
        } else {
            this.cookies.set(StoryPlayerFacade.TIMELINE_KEY, all);
        }
    }
}
