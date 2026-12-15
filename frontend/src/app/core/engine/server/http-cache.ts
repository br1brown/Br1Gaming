/** Le politiche di `Cache-Control` del server Node, con un nome: chi aggiunge una rotta sceglie una di queste invece di
 *  riscrivere la stringa. */
export const CacheControl = {
    /** Un anno, mai rivalidato: solo per un URL che cambia quando cambia il contenuto (hash nel nome, `?v=` d'impronta). */
    immutable: 'public, max-age=31536000, immutable',
    /** Tenuta in cache ma rivalidata a ogni uso (ETag): il contenuto può cambiare sotto lo stesso URL. */
    revalidate: 'no-cache',
    /** Mai in cache: errori transitori, file del Service Worker. */
    none: 'no-store',
    /** Pubblica per `seconds` secondi, poi rivalidata. */
    publicFor: (seconds: number): string => `public, max-age=${seconds}`,
} as const;
