import QRCode from "qrcode";

/**
 * Génère un QR code SVG côté serveur pour un ticket.
 * Le QR encode `TKT:<code>` — le scanner détecte ce préfixe et
 * recharge tous les articles du ticket dans le panier.
 */
export async function TicketBarcode({
  code,
  size = 140,
  className = "",
}: {
  code: string;
  size?: number;
  className?: string;
}) {
  const payload = `TKT:${code}`;
  const svg = await QRCode.toString(payload, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 0,
    width: size,
    color: {
      dark: "#1C1612",
      light: "#00000000", // transparent
    },
  });

  return (
    <div
      className={className}
      style={{ width: size, height: size, lineHeight: 0 }}
      // SVG généré côté serveur, sûr (input contrôlé)
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
