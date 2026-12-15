/**
 * Diagrama de referencia del gesto pistola: índice y anular extendidos como
 * cañón, medio y meñique cerrados, pulgar libre; el disparo es un
 * micro-empujón de la mano o una bajada rápida del pulgar.
 */
export function GestureDiagram() {
  const piel = '#f0bd8a';
  const trazo = '#a96f3f';
  return (
    <svg
      viewBox="0 0 320 190"
      role="img"
      aria-label="Diagrama de una mano en forma de pistola: el índice y el anular extendidos apuntan hacia la diana, el medio y el meñique están cerrados, el pulgar va libre y un micro-empujón o bajar el pulgar dispara."
      className="h-auto w-full max-w-xs"
    >
      {/* Antebrazo y manga */}
      <path
        d="M58 190 L96 118 L134 140 L106 190 Z"
        fill={piel}
        stroke={trazo}
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M28 190 L64 126 L92 144 L62 190 Z"
        fill="#1d4ed8"
        stroke="#173a8a"
        strokeWidth="3"
        strokeLinejoin="round"
      />

      {/* Palma */}
      <rect
        x="95"
        y="72"
        width="92"
        height="72"
        rx="26"
        fill={piel}
        stroke={trazo}
        strokeWidth="3"
        transform="rotate(-8 141 108)"
      />

      {/* Dedos cerrados (medio y meñique) */}
      <circle cx="168" cy="132" r="17" fill={piel} stroke={trazo} strokeWidth="3" />
      <circle cx="125" cy="146" r="14" fill={piel} stroke={trazo} strokeWidth="3" />

      {/* Índice extendido: el cañón */}
      <rect
        x="150"
        y="56"
        width="120"
        height="26"
        rx="13"
        fill={piel}
        stroke={trazo}
        strokeWidth="3"
        transform="rotate(-7 150 69)"
      />

      {/* Anular extendido: segundo dedo del cañón */}
      <rect
        x="152"
        y="84"
        width="108"
        height="24"
        rx="12"
        fill={piel}
        stroke={trazo}
        strokeWidth="3"
        transform="rotate(-7 152 96)"
      />

      {/* Pulgar hacia arriba (opcional): el martillo */}
      <rect
        x="112"
        y="14"
        width="27"
        height="68"
        rx="13"
        fill={piel}
        stroke={trazo}
        strokeWidth="3"
        transform="rotate(14 125 82)"
      />

      {/* Línea de mira hacia la diana */}
      <line
        x1="272"
        y1="50"
        x2="292"
        y2="42"
        stroke="#f87171"
        strokeWidth="3"
        strokeDasharray="6 5"
        strokeLinecap="round"
      />
      <circle cx="304" cy="38" r="11" fill="none" stroke="#f87171" strokeWidth="3" />
      <circle cx="304" cy="38" r="5" fill="none" stroke="#f87171" strokeWidth="2.5" />
      <circle cx="304" cy="38" r="1.8" fill="#f87171" />

      {/* Flecha: pulgar arriba = armado */}
      <path
        d="M162 34 L162 12 M154 20 L162 11 L170 20"
        fill="none"
        stroke="#4ade80"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Flecha: bajar el pulgar = disparo */}
      <path
        d="M96 66 L96 92 M88 84 L96 93 L104 84"
        fill="none"
        stroke="#fbbf24"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <text
        x="176"
        y="22"
        fill="#ffffff"
        fontSize="13"
        fontWeight="700"
        stroke="rgba(0,0,0,0.45)"
        strokeWidth="3"
        paintOrder="stroke"
      >
        pulgar libre ↑
      </text>
      <text
        x="252"
        y="84"
        fill="#ffffff"
        fontSize="13"
        fontWeight="700"
        stroke="rgba(0,0,0,0.45)"
        strokeWidth="3"
        paintOrder="stroke"
      >
        índice →
      </text>
      <text
        x="252"
        y="116"
        fill="#ffffff"
        fontSize="13"
        fontWeight="700"
        stroke="rgba(0,0,0,0.45)"
        strokeWidth="3"
        paintOrder="stroke"
      >
        anular →
      </text>
      <text
        x="16"
        y="104"
        fill="#ffffff"
        fontSize="13"
        fontWeight="700"
        stroke="rgba(0,0,0,0.45)"
        strokeWidth="3"
        paintOrder="stroke"
      >
        baja ↓ ¡dispara!
      </text>
    </svg>
  );
}
