using Microsoft.AspNetCore.HttpOverrides;
using Backend.Models.Configuration;

namespace Backend.Security;

/// <summary>Da chi il backend accetta X-Forwarded-For/Proto: la rete Docker del proprio container (il Node SSR dello stesso progetto),
/// il gateway di quella rete solo con <see cref="SecurityOptions.BehindProxy"/>. Separato da <see cref="SecurityExtensions"/>: è la
/// parte che dipende dalla rete della macchina, non dalle regole di sicurezza.</summary>
internal static class ForwardedHeadersSetup
{
    /// <summary>Reti private (RFC 1918, ULA) che possono contenere una rete Docker: una rete di un'interfaccia fuori da
    /// queste (un IP pubblico, es. un container in rete host) non è mai fidata.</summary>
    private static readonly IPNetwork[] PrivateRanges =
    [
        new(System.Net.IPAddress.Parse("10.0.0.0"), 8),
        new(System.Net.IPAddress.Parse("172.16.0.0"), 12),
        new(System.Net.IPAddress.Parse("192.168.0.0"), 16),
        new(System.Net.IPAddress.Parse("fc00::"), 7),
    ];

    /// <summary>Reti private delle interfacce del container (senza loopback) da cui accettare X-Forwarded-*, e i loro
    /// gateway. Un gateway che il sistema non riporta si deduce come primo indirizzo della rete IPv4, la convenzione di
    /// Docker: meglio escludere un indirizzo in più che fidarsi di un gateway non visto.</summary>
    private static (List<IPNetwork> Networks, List<System.Net.IPAddress> Gateways) ContainerNetworks()
    {
        var networks = new List<IPNetwork>();
        var gateways = new List<System.Net.IPAddress>();
        foreach (var nic in System.Net.NetworkInformation.NetworkInterface.GetAllNetworkInterfaces())
        {
            if (nic.OperationalStatus != System.Net.NetworkInformation.OperationalStatus.Up
                || nic.NetworkInterfaceType == System.Net.NetworkInformation.NetworkInterfaceType.Loopback)
                continue;
            var props = nic.GetIPProperties();
            foreach (var addr in props.UnicastAddresses)
            {
                if (addr.Address.IsIPv6LinkLocal) continue;
                var prefix = addr.PrefixLength;
                var bytes = addr.Address.GetAddressBytes();
                for (var i = 0; i < bytes.Length; i++)
                {
                    var bits = Math.Clamp(prefix - i * 8, 0, 8);
                    bytes[i] &= (byte)(0xFF << (8 - bits));
                }
                var network = new IPNetwork(new System.Net.IPAddress(bytes), prefix);
                if (!PrivateRanges.Any(r => r.Contains(network.Prefix) && r.PrefixLength <= prefix)) continue;
                networks.Add(network);
                if (addr.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork && prefix < 31)
                {
                    var first = (byte[])bytes.Clone();
                    first[^1] |= 1;
                    gateways.Add(new System.Net.IPAddress(first));
                }
            }
            gateways.AddRange(props.GatewayAddresses.Select(g => g.Address)
                .Where(a => !a.Equals(System.Net.IPAddress.Any) && !a.Equals(System.Net.IPAddress.IPv6Any)));
        }
        return (networks, gateways.Select(Normalize).Distinct().ToList());
    }

    /// <summary>Indirizzo confrontabile: IPv4 mappato in IPv6 riportato a IPv4, scope IPv6 tolto.</summary>
    private static System.Net.IPAddress Normalize(System.Net.IPAddress address) =>
        address.IsIPv4MappedToIPv6 ? address.MapToIPv4() : new System.Net.IPAddress(address.GetAddressBytes());

    /// <summary>Aggiunge <c>UseForwardedHeaders</c> con le reti fidate calcolate all'avvio.</summary>
    public static void UseTemplateForwardedHeaders(this WebApplication app, SecurityOptions security)
    {
        // X-Forwarded-For/Proto letti sempre, ma solo dalla rete del container: il browser passa dal Node SSR dello
        // stesso progetto, che li riscrive con un solo IP già risolto (il visitatore), e senza leggerli il rate limiter
        // metterebbe tutti in un bucket solo, quello del container frontend. Un altro progetto sulla stessa macchina sta
        // su un'altra rete Docker e non è fidato. Il gateway della rete (da cui arriva chi passa per una porta pubblicata
        // con il proxy userland, es. un nginx dell'host verso 127.0.0.1) è fidato solo con BehindProxy: senza un proxy
        // davanti, da lì arriverebbe anche un client esterno del backend pubblico, che potrebbe falsificare l'header.
        var fwdOptions = new ForwardedHeadersOptions
        {
            ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto,
            ForwardLimit = 1
        };
        fwdOptions.KnownNetworks.Clear();
        fwdOptions.KnownProxies.Clear();
        fwdOptions.KnownProxies.Add(System.Net.IPAddress.Loopback);
        fwdOptions.KnownProxies.Add(System.Net.IPAddress.IPv6Loopback);
        var (networks, gateways) = ContainerNetworks();
        foreach (var network in networks) fwdOptions.KnownNetworks.Add(network);
        app.Logger.LogInformation("Forwarded headers fidati dalle reti {Reti}; gateway {Gateway}",
            string.Join(", ", networks.Select(n => $"{n.Prefix}/{n.PrefixLength}")),
            (security.BehindProxy ? "fidati (BehindProxy): " : "esclusi: ") + string.Join(", ", gateways));
        if (!security.BehindProxy && gateways.Count > 0)
        {
            // Il gateway sta dentro la rete fidata: senza un proxy davanti i suoi X-Forwarded-* si tolgono prima di leggerli.
            app.Use(async (context, next) =>
            {
                var remote = context.Connection.RemoteIpAddress;
                if (remote is not null && gateways.Contains(Normalize(remote)))
                {
                    context.Request.Headers.Remove(ForwardedHeadersDefaults.XForwardedForHeaderName);
                    context.Request.Headers.Remove(ForwardedHeadersDefaults.XForwardedProtoHeaderName);
                }
                await next();
            });
        }
        app.UseForwardedHeaders(fwdOptions);
    }
}
