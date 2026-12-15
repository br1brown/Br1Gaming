namespace Backend.Models;

/// <summary>503: l'identità composta (<c>ComposeIdentityAsync</c>, o lo <c>IIdentityStore</c> registrato dal progetto) non ha il nome
/// del titolare (<c>ragioneSociale</c> o <c>titolareDelTrattamento.nome</c>) o una sua mail valida (<c>contatti.email</c> o
/// <c>contatti.pec</c>). Le pagine legali rimandano «ai recapiti in fondo alla pagina» e la
/// Privacy Policy deve dire chi è il titolare e come contattarlo (art. 13 GDPR): senza, il sito non ha pagine legali da servire. 503 e non 500:
/// come <see cref="MailNotConfiguredException"/>, è il sito a non essere pronto, non un bug, e un'identità composta altrove (DB, API) può
/// tornare valida senza un nuovo deploy. Il <c>type</c> del ProblemDetails (<see cref="TypeUri"/>) lo distingue da un 503 qualunque:
/// il server SSR rifiuta di partire, le pagine legali rispondono 503.</summary>
public sealed class IdentityContactMissingException : ApiException
{
    /// <summary><c>type</c> del ProblemDetails, lo stesso che il frontend confronta (<c>IDENTITY_CONTACT_MISSING_TYPE</c>).</summary>
    public const string TypeUri = "urn:br1:identity-contact-missing";

    /// <summary>Crea l'eccezione con chiave <c>error_identity_contact_missing</c>, status 503 e <c>type</c> <see cref="TypeUri"/>.</summary>
    public IdentityContactMissingException()
        : base("error_identity_contact_missing", 503)
    {
        ProblemType = TypeUri;
    }
}
