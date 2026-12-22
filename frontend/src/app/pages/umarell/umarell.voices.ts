/** Le battute dell'umarell: cosa dice, quando lo dice e con che gesto. Testi e tempi vengono dalla
 *  trascrizione dei file in `assets/files/umarell/sfx/`: chi cambia un audio aggiorna anche qui. */

/** Gesti che durano quanto la battuta (animazioni `uma.*` della scena). */
export type VoiceGesture = 'indica' | 'ricordo' | 'furia' | 'polvere' | 'rumore' | 'sbaglio';

export interface VoiceLine {
    /** Secondi dall'inizio dell'audio. */
    readonly at: number;
    readonly text: string;
    /** Assente = continua il gesto della riga prima. */
    readonly gesture?: VoiceGesture;
}

export interface Voice {
    /** Id in `mapping.json`. */
    readonly asset: string;
    /** Durata in secondi: finita quella, la didascalia sparisce anche se l'audio non è partito. */
    readonly seconds: number;
    readonly lines: readonly VoiceLine[];
}

export const VOICES = {
    ferro: { asset: 'umarell.sfx.ferro', seconds: 3.9, lines: [
        { at: 0, text: 'Uè, giovane!', gesture: 'indica' },
        { at: 1.1, text: 'Lì ci voleva il ferro da dodici, allora!' },
    ] },
    livella: { asset: 'umarell.sfx.livella', seconds: 6.7, lines: [
        { at: 0, text: 'Ma l\'avete controllata con la livella, eh?', gesture: 'indica' },
        { at: 3.2, text: 'Adesso la chiamate "la bolla"!', gesture: 'ricordo' },
        { at: 5, text: 'La bolla non fa un culo!', gesture: 'furia' },
    ] },
    gettata: { asset: 'umarell.sfx.gettata', seconds: 9.0, lines: [
        { at: 0, text: 'Ma guarda lì!', gesture: 'indica' },
        { at: 2, text: 'Ma guarda che gettata storta!' },
        { at: 4.4, text: 'Ai miei tempi la gettata era tutta diversa, eh?', gesture: 'ricordo' },
    ] },
    cemento: { asset: 'umarell.sfx.cemento', seconds: 7.2, lines: [
        { at: 0, text: '…', gesture: 'indica' },
        { at: 1.2, text: 'Troppa sabbia! Poco cemento!' },
        { at: 4.4, text: 'Si vede subito che questa cosa non terrà mai!', gesture: 'furia' },
    ] },
    impalcatura: { asset: 'umarell.sfx.impalcatura', seconds: 6.5, lines: [
        { at: 0, text: 'Ai miei tempi l\'impalcatura non c\'era mica bisogno, eh!', gesture: 'ricordo' },
        { at: 4, text: 'Si faceva tutto rampicandosi.' },
    ] },
    orario: { asset: 'umarell.sfx.orario', seconds: 14.8, lines: [
        { at: 0, text: 'Ancora fermi a quest\'ora?', gesture: 'indica' },
        { at: 2.6, text: 'Ai miei tempi si lavorava anche alle 14…', gesture: 'ricordo' },
        { at: 5, text: '…e non ci si fermava in queste stupide pause pranzo.' },
        { at: 9.4, text: 'Ma va a cagare, sti giovani d\'oggi che non vogliono fare un cazzo!', gesture: 'furia' },
        { at: 12.7, text: 'Pigri, pigri e noiosi.' },
    ] },
    sicurezza: { asset: 'umarell.sfx.sicurezza', seconds: 12.8, lines: [
        { at: 0, text: 'Pure il casco vi mettete!', gesture: 'indica' },
        { at: 1.9, text: 'Quando ero giovane io spaccavo le noci di cocco col culo…', gesture: 'ricordo' },
        { at: 5, text: '…attraversavo i fossi per lungo!' },
        { at: 6.8, text: 'Non avevo mica bisogno di queste cose…' },
        { at: 9.7, text: '…tipo i dispositivi personali di protezione.', gesture: 'furia' },
    ] },
    rumore: { asset: 'umarell.sfx.rumore', seconds: 10.3, lines: [
        { at: 0, text: 'Menomale che sono sordo, eh!', gesture: 'rumore' },
        { at: 2.3, text: 'Sennò tutti questi macchinari, questo baccano…' },
        { at: 5.2, text: '…veramente mi davano fastidio alle orecchie.' },
        { at: 8, text: 'Ma per fortuna io non sento niente.', gesture: 'ricordo' },
    ] },
    polvere: { asset: 'umarell.sfx.polvere', seconds: 9.9, lines: [
        { at: 0, text: 'Coff! Coff!', gesture: 'polvere' },
        { at: 2.9, text: 'Ah, questa polvere!' },
        { at: 5.4, text: 'Andava bagnato per terra, eh!', gesture: 'indica' },
        { at: 7.6, text: 'Ma voi giovani cosa ne potete sapere?', gesture: 'ricordo' },
    ] },
    sindacato: { asset: 'umarell.sfx.sindacato', seconds: 9.0, lines: [
        { at: 0, text: 'Ancora in pausa? Scansafatiche!', gesture: 'furia' },
        { at: 3.3, text: 'Il bilanciamento vita-lavoro!', gesture: 'ricordo' },
        { at: 5.9, text: 'I sindacati vi hanno rovinati, a voi!', gesture: 'furia' },
    ] },
    fail: { asset: 'umarell.sfx.fail', seconds: 4.7, lines: [
        { at: 0, text: 'Ma vaff… (farfuglia)', gesture: 'sbaglio' },
    ] },
} as const satisfies Record<string, Voice>;

export type VoiceKey = keyof typeof VOICES;
