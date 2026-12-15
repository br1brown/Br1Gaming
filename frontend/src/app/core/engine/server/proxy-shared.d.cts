/** Tipi di `proxy-shared.cjs`. */
export declare const API_PREFIX_PATTERN: RegExp;
export declare function gatewayError(code: string | undefined): {
    status: 502 | 504;
    body: { status: 502 | 504; title: string; detail: string };
};
