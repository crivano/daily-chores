"use client";

import { useId } from "react";

import type { MascotMood, MascotSpecies, MascotStage } from "@/lib/domain/gamification";

interface MascotAvatarProps {
  species: MascotSpecies;
  stage: MascotStage;
  mood: MascotMood;
  hat?: string | null;
  accessory?: string | null;
  backdrop?: string | null;
  animation?: "idle" | "celebrate" | "hurt";
  className?: string;
}

function BackdropLayer({ backdrop, uid }: { backdrop: string; uid: string }) {
  switch (backdrop) {
    case "backdrop_garden":
      return (
        <g>
          <defs>
            <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ecfdf5" />
              <stop offset="65%" stopColor="#d1fae5" />
              <stop offset="100%" stopColor="#a7f3d0" />
            </linearGradient>
          </defs>
          <rect width="160" height="160" fill={`url(#${uid}-bg)`} />
          {/* Bambus suaves ao fundo */}
          <rect x="14" y="6" width="8" height="154" rx="4" fill="#34d399" opacity="0.45" />
          <line x1="14" y1="45" x2="22" y2="45" stroke="#059669" strokeWidth="1.5" opacity="0.4" />
          <line x1="14" y1="92" x2="22" y2="92" stroke="#059669" strokeWidth="1.5" opacity="0.4" />
          <rect x="27" y="22" width="6" height="138" rx="3" fill="#10b981" opacity="0.35" />
          <rect x="136" y="12" width="8" height="148" rx="4" fill="#34d399" opacity="0.45" />
          <line x1="136" y1="62" x2="144" y2="62" stroke="#059669" strokeWidth="1.5" opacity="0.4" />
          <ellipse cx="80" cy="148" rx="92" ry="25" fill="#6ee7b7" />
          {/* Pétalas */}
          <ellipse cx="44" cy="30" rx="3.5" ry="2" transform="rotate(-25 44 30)" fill="#fda4af" />
          <ellipse cx="122" cy="40" rx="3" ry="1.8" transform="rotate(20 122 40)" fill="#fda4af" />
          <ellipse cx="110" cy="20" rx="2.8" ry="1.6" transform="rotate(-10 110 20)" fill="#fecdd3" />
        </g>
      );
    case "backdrop_beach":
      return (
        <g>
          <defs>
            <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="62%" stopColor="#bae6fd" />
              <stop offset="62%" stopColor="#0ea5e9" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>
          </defs>
          <rect width="160" height="160" fill={`url(#${uid}-bg)`} />
          <circle cx="128" cy="28" r="15" fill="#fef08a" opacity="0.4" />
          <circle cx="128" cy="28" r="11" fill="#fde047" />
          <path d="M0 128 Q80 112 160 128 L160 160 L0 160 Z" fill="#fde68a" />
          <path d="M0 128 Q80 112 160 128" stroke="#fef9c3" strokeWidth="3" fill="none" />
          <path d="M18 106 Q46 102 74 106" stroke="#ffffff" strokeWidth="2" fill="none" opacity="0.65" strokeLinecap="round" />
        </g>
      );
    case "backdrop_gym":
      return (
        <g>
          <defs>
            <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1e1b4b" />
              <stop offset="100%" stopColor="#312e81" />
            </linearGradient>
          </defs>
          <rect width="160" height="160" fill={`url(#${uid}-bg)`} />
          <circle cx="80" cy="84" r="58" fill="none" stroke="#f97316" strokeWidth="2.5" opacity="0.35" strokeDasharray="8 5" />
          <circle cx="80" cy="84" r="46" fill="none" stroke="#22d3ee" strokeWidth="1.5" opacity="0.25" />
          <rect x="0" y="130" width="160" height="30" fill="#0f172a" opacity="0.85" />
          <line x1="0" y1="130" x2="160" y2="130" stroke="#f97316" strokeWidth="2.5" opacity="0.85" />
        </g>
      );
    case "backdrop_night":
      return (
        <g>
          <defs>
            <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#090d1f" />
              <stop offset="100%" stopColor="#1e1b4b" />
            </linearGradient>
          </defs>
          <rect width="160" height="160" fill={`url(#${uid}-bg)`} />
          <circle cx="124" cy="30" r="13" fill="#fef08a" />
          <circle cx="130" cy="26" r="11" fill="#0f1530" />
          <circle cx="26" cy="26" r="1.8" fill="#fef9c3" />
          <circle cx="52" cy="18" r="1.4" fill="#ffffff" />
          <circle cx="90" cy="22" r="1.6" fill="#fef08a" />
          <circle cx="18" cy="64" r="1.2" fill="#ffffff" />
          <circle cx="142" cy="68" r="1.5" fill="#fef9c3" />
          <ellipse cx="80" cy="148" rx="92" ry="24" fill="#312e81" />
        </g>
      );
    case "backdrop_space":
      return (
        <g>
          <defs>
            <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#070a14" />
              <stop offset="55%" stopColor="#221040" />
              <stop offset="100%" stopColor="#0c4a6e" />
            </linearGradient>
          </defs>
          <rect width="160" height="160" fill={`url(#${uid}-bg)`} />
          <circle cx="28" cy="30" r="10.5" fill="#38bdf8" opacity="0.9" />
          <ellipse cx="28" cy="30" rx="18" ry="4" fill="none" stroke="#bae6fd" strokeWidth="2" transform="rotate(-18 28 30)" />
          <circle cx="132" cy="34" r="5.5" fill="#f472b6" opacity="0.85" />
          <circle cx="72" cy="18" r="1.5" fill="#ffffff" />
          <circle cx="108" cy="22" r="1.8" fill="#fde047" />
          <circle cx="144" cy="74" r="1.5" fill="#ffffff" />
          <circle cx="16" cy="88" r="1.4" fill="#bae6fd" />
          <ellipse cx="80" cy="148" rx="90" ry="22" fill="#1e293b" />
        </g>
      );
    case "backdrop_morning":
    default:
      return (
        <g>
          <defs>
            <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#bae6fd" />
              <stop offset="65%" stopColor="#e0f2fe" />
              <stop offset="100%" stopColor="#fef9c3" />
            </linearGradient>
          </defs>
          <rect width="160" height="160" fill={`url(#${uid}-bg)`} />
          <circle cx="128" cy="30" r="16" fill="#fef08a" opacity="0.5" />
          <circle cx="128" cy="30" r="11" fill="#fde047" />
          <ellipse cx="34" cy="30" rx="15" ry="6.5" fill="#ffffff" opacity="0.88" />
          <ellipse cx="44" cy="28" rx="10" ry="5.5" fill="#ffffff" opacity="0.88" />
          <ellipse cx="80" cy="148" rx="94" ry="25" fill="#86efac" />
        </g>
      );
  }
}

/**
 * Olhos, bochechas e boca no sistema canônico compartilhado:
 * Olho esquerdo = (65, 77), Olho direito = (95, 77), Boca = (80, 88).
 */
function EyesAndMouth({ mood, species }: { mood: MascotMood; species: MascotSpecies }) {
  const isRobot = species === "robot";
  const eyeFill = isRobot ? "#38bdf8" : "#18181b";
  const mouthStroke = isRobot ? "#94a3b8" : "#27272a";

  if (mood === "SHOCKED") {
    return (
      <g>
        <circle cx="65" cy="77" r="6.8" fill="#ffffff" stroke="#18181b" strokeWidth="2.2" />
        <circle cx="65" cy="77" r="2.4" fill="#18181b" />
        <circle cx="95" cy="77" r="6.8" fill="#ffffff" stroke="#18181b" strokeWidth="2.2" />
        <circle cx="95" cy="77" r="2.4" fill="#18181b" />
        <ellipse cx="80" cy="89.5" rx="4.2" ry="5" fill={isRobot ? "#38bdf8" : "#18181b"} />
      </g>
    );
  }

  if (mood === "SICK") {
    return (
      <g>
        {/* Adesivo refrescante na testa */}
        {!isRobot && (
          <g transform="translate(82 55) rotate(-5)">
            <rect x="0" y="0" width="16" height="8" rx="2.5" fill="#bae6fd" stroke="#0284c7" strokeWidth="1.2" />
            <line x1="3" y1="4" x2="13" y2="4" stroke="#ffffff" strokeWidth="1.2" strokeLinecap="round" opacity="0.8" />
          </g>
        )}
        {/* Olhos em X */}
        <path d="M60 72.5 l10 9 M70 72.5 l-10 9" stroke={eyeFill} strokeWidth="2.8" strokeLinecap="round" />
        <path d="M90 72.5 l10 9 M100 72.5 l-10 9" stroke={eyeFill} strokeWidth="2.8" strokeLinecap="round" />
        {/* Boca trêmula */}
        <path
          d="M72 89.5 q4 -2.8 8 0 t8 0"
          fill="none"
          stroke={mouthStroke}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        {/* Termômetro no canto da boca */}
        <g transform="translate(86 87) rotate(20)">
          <rect x="0" y="0" width="18" height="4.8" rx="2.4" fill="#ffffff" stroke="#64748b" strokeWidth="1.1" />
          <rect x="2.2" y="1.4" width="10" height="2" rx="1" fill="#ef4444" />
        </g>
      </g>
    );
  }

  if (mood === "TIRED") {
    return (
      <g>
        <path d="M59 77 q6 4.5 12 0" fill="none" stroke={eyeFill} strokeWidth="2.8" strokeLinecap="round" />
        <path d="M89 77 q6 4.5 12 0" fill="none" stroke={eyeFill} strokeWidth="2.8" strokeLinecap="round" />
        <path d="M74 89 q6 -2 12 0" fill="none" stroke={mouthStroke} strokeWidth="2.2" strokeLinecap="round" />
      </g>
    );
  }

  if (mood === "ECSTATIC") {
    return (
      <g>
        <path d="M59 78 q6 -7.5 12 0" fill="none" stroke={eyeFill} strokeWidth="3" strokeLinecap="round" />
        <path d="M89 78 q6 -7.5 12 0" fill="none" stroke={eyeFill} strokeWidth="3" strokeLinecap="round" />
        {!isRobot && (
          <>
            <ellipse cx="56" cy="84" rx="4.5" ry="2.5" fill="#fb7185" opacity="0.55" />
            <ellipse cx="104" cy="84" rx="4.5" ry="2.5" fill="#fb7185" opacity="0.55" />
          </>
        )}
        {isRobot ? (
          <path d="M72 86 Q80 92 88 86" fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
        ) : (
          <path
            d="M72.5 85.5 Q80 95 87.5 85.5 Z"
            fill="#fb7185"
            stroke="#27272a"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        )}
      </g>
    );
  }

  return (
    <g>
      {/* Olhos brilhantes com duplo reflexo */}
      <circle cx="65" cy="77" r="5.3" fill={eyeFill} />
      <circle cx="95" cy="77" r="5.3" fill={eyeFill} />
      <circle cx="63.3" cy="75" r="2" fill="#ffffff" />
      <circle cx="93.3" cy="75" r="2" fill="#ffffff" />
      <circle cx="66.8" cy="78.8" r="0.9" fill="#ffffff" opacity="0.8" />
      <circle cx="96.8" cy="78.8" r="0.9" fill="#ffffff" opacity="0.8" />

      {mood === "HAPPY" && (
        <>
          {!isRobot && (
            <>
              <ellipse cx="56" cy="84" rx="4" ry="2.2" fill="#fb7185" opacity="0.45" />
              <ellipse cx="104" cy="84" rx="4" ry="2.2" fill="#fb7185" opacity="0.45" />
            </>
          )}
          {species === "cat" ? (
            <path
              d="M73 86.5 Q76.5 90.5 80 86.5 Q83.5 90.5 87 86.5"
              fill="none"
              stroke={mouthStroke}
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : (
            <path
              d="M73.5 86.5 Q80 92 86.5 86.5"
              fill="none"
              stroke={isRobot ? "#38bdf8" : mouthStroke}
              strokeWidth="2.3"
              strokeLinecap="round"
            />
          )}
        </>
      )}

      {mood === "NEUTRAL" && (
        <line
          x1="74"
          y1="88"
          x2="86"
          y2="88"
          stroke={isRobot ? "#38bdf8" : mouthStroke}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      )}
    </g>
  );
}

/**
 * Silhuetas desenhadas em dois passes (contorno externo unificado → preenchimento
 * limpo sem traços internos) para que orelhas, chifres e cabeça formem uma peça só.
 */
function SpeciesBody({
  species,
  stage,
  mood,
  hat,
  uid,
}: {
  species: MascotSpecies;
  stage: MascotStage;
  mood: MascotMood;
  hat?: string | null;
  uid: string;
}) {
  const hideAntennaForHat = hat === "hat_cap" || hat === "hat_wizard" || hat === "hat_crown";

  if (species === "cat") {
    const stroke = "#92400e";
    const headPath =
      "M 47 77 C 47 58 60 48 80 48 C 100 48 113 58 113 77 C 113 94 100 103 80 103 C 60 103 47 94 47 77 Z";
    const earL = "M 49 69 C 44 50 47 34 55 36 C 62 38 68 47 71 52 Z";
    const earR = "M 111 69 C 116 50 113 34 105 36 C 98 38 92 47 89 52 Z";
    const bodyPath =
      "M 54 113 C 54 98 65 93 80 93 C 95 93 106 98 106 113 C 106 128 97 135 80 135 C 63 135 54 128 54 113 Z";

    return (
      <g>
        <defs>
          <linearGradient id={`${uid}-cat-head`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fde047" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
          <linearGradient id={`${uid}-cat-body`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
        </defs>

        {/* Rabo atrás do corpo */}
        <path d="M 103 123 C 127 123 135 102 125 90" fill="none" stroke={stroke} strokeWidth="12" strokeLinecap="round" />
        <path d="M 103 123 C 127 123 135 102 125 90" fill="none" stroke="#f59e0b" strokeWidth="7.5" strokeLinecap="round" />
        <circle cx="125" cy="90" r="3.8" fill="#fef3c7" />

        {/* Corpo: passe 1 (contorno) + passe 2 (preenchimento) */}
        <path d={bodyPath} fill={stroke} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />
        <ellipse cx="64" cy="133" rx="8" ry="5" fill={stroke} stroke={stroke} strokeWidth="4.5" />
        <ellipse cx="96" cy="133" rx="8" ry="5" fill={stroke} stroke={stroke} strokeWidth="4.5" />

        <path d={bodyPath} fill={`url(#${uid}-cat-body)`} />
        <ellipse cx="80" cy="117" rx="15" ry="13.5" fill="#fef3c7" />
        <ellipse cx="64" cy="133" rx="8" ry="5" fill="#fbbf24" />
        <ellipse cx="96" cy="133" rx="8" ry="5" fill="#fbbf24" />

        {/* Cabeça + orelhas unificadas: passe 1 (contorno) + passe 2 (preenchimento) */}
        <g>
          <path d={earL} fill={stroke} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />
          <path d={earR} fill={stroke} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />
          <path d={headPath} fill={stroke} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />

          <path d={earL} fill={`url(#${uid}-cat-head)`} />
          <path d={earR} fill={`url(#${uid}-cat-head)`} />
          <path d={headPath} fill={`url(#${uid}-cat-head)`} />
        </g>

        {/* Orelhinhas internas encaixadas */}
        <path d="M 52 60 C 49 48 51 41 55 41.5 C 59 42.5 63 48 65 53 Z" fill="#fda4af" opacity="0.85" />
        <path d="M 108 60 C 111 48 109 41 105 41.5 C 101 42.5 97 48 95 53 Z" fill="#fda4af" opacity="0.85" />

        {/* Listras sutis na testa */}
        <path d="M 80 49 L 80 55 M 74 50 L 75 55 M 86 50 L 85 55" stroke="#d97706" strokeWidth="2.2" strokeLinecap="round" opacity="0.7" />

        {/* Focinho creme */}
        <ellipse cx="80" cy="87" rx="13" ry="8.5" fill="#fef3c7" opacity="0.8" />
        <polygon points="77.2,81.5 82.8,81.5 80,85" fill="#fb7185" />

        {/* Bigodes delicados */}
        <path
          d="M 42 79 L 53 81 M 42 86 L 53 85 M 118 79 L 107 81 M 118 86 L 107 85"
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinecap="round"
          opacity="0.7"
        />

        {stage >= 2 && (
          <polygon
            points="80,107 82.4,112.2 88,113 84,117 85,122.5 80,119.8 75,122.5 76,117 72,113 77.6,112.2"
            fill={stage === 3 ? "#fde047" : "#fb923c"}
            stroke={stroke}
            strokeWidth="1.2"
          />
        )}

        <EyesAndMouth mood={mood} species={species} />
      </g>
    );
  }

  if (species === "fox") {
    const stroke = "#7c2d12";
    const headPath =
      "M 46 77 C 46 58 60 48 80 48 C 100 48 114 58 114 77 C 114 94 100 103 80 103 C 60 103 46 94 46 77 Z";
    const earL = "M 48 68 C 41 45 43 27 51 28 C 59 29 67 43 72 52 Z";
    const earR = "M 112 68 C 119 45 117 27 109 28 C 101 29 93 43 88 52 Z";
    const bodyPath =
      "M 55 113 C 55 98 66 93 80 93 C 94 93 105 98 105 113 C 105 128 96 135 80 135 C 64 135 55 128 55 113 Z";
    const tailPath = "M 102 122 C 128 122 140 98 128 80 C 121 82 112 94 104 111 Z";

    return (
      <g>
        <defs>
          <linearGradient id={`${uid}-fox-head`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fb923c" />
            <stop offset="100%" stopColor="#ea580c" />
          </linearGradient>
          <linearGradient id={`${uid}-fox-body`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f97316" />
            <stop offset="100%" stopColor="#c2410c" />
          </linearGradient>
        </defs>

        {/* Cauda fofa */}
        <path d={tailPath} fill={stroke} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />
        <path d={tailPath} fill="#ea580c" />
        <path d="M 122 86 C 126 83 128 81 128 80 C 134 88 133 97 128 104 C 124 98 120 94 122 86 Z" fill="#fff7ed" />

        {/* Corpo + patas */}
        <path d={bodyPath} fill={stroke} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />
        <ellipse cx="64" cy="133" rx="8" ry="5" fill={stroke} stroke={stroke} strokeWidth="4.5" />
        <ellipse cx="96" cy="133" rx="8" ry="5" fill={stroke} stroke={stroke} strokeWidth="4.5" />

        <path d={bodyPath} fill={`url(#${uid}-fox-body)`} />
        <ellipse cx="80" cy="117" rx="14.5" ry="13.5" fill="#fff7ed" />
        <ellipse cx="64" cy="133" rx="8" ry="5" fill="#431407" />
        <ellipse cx="96" cy="133" rx="8" ry="5" fill="#431407" />

        {/* Cabeça + orelhas unificadas */}
        <path d={earL} fill={stroke} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />
        <path d={earR} fill={stroke} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />
        <path d={headPath} fill={stroke} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />

        <path d={earL} fill={`url(#${uid}-fox-head)`} />
        <path d={earR} fill={`url(#${uid}-fox-head)`} />
        <path d={headPath} fill={`url(#${uid}-fox-head)`} />

        {/* Pontas escuras e interior creme das orelhas */}
        <path d="M 46 39 C 47 31 49 28 51 28 C 55 28.5 58 33 61 38 Z" fill="#431407" />
        <path d="M 114 39 C 113 31 111 28 109 28 C 105 28.5 102 33 99 38 Z" fill="#431407" />
        <path d="M 52 60 C 49 48 51 41 55 41.5 C 59 42.5 63 48 65 53 Z" fill="#ffedd5" />
        <path d="M 108 60 C 111 48 109 41 105 41.5 C 101 42.5 97 48 95 53 Z" fill="#ffedd5" />

        {/* Bochechas creme em arco suave */}
        <path
          d="M 47.5 81 Q 63 77 80 91 Q 97 77 112.5 81 C 108 95 96 102.5 80 102.5 C 64 102.5 52 95 47.5 81 Z"
          fill="#fff7ed"
        />
        <ellipse cx="80" cy="82.5" rx="3.5" ry="2.6" fill="#18181b" />

        {stage >= 2 && (
          <polygon
            points="80,107 82.4,112.2 88,113 84,117 85,122.5 80,119.8 75,122.5 76,117 72,113 77.6,112.2"
            fill={stage === 3 ? "#fde047" : "#fb923c"}
            stroke={stroke}
            strokeWidth="1.2"
          />
        )}

        <EyesAndMouth mood={mood} species={species} />
      </g>
    );
  }

  if (species === "dragon") {
    const stroke = "#064e3b";
    const headPath =
      "M 47 77 C 47 58 60 48 80 48 C 100 48 113 58 113 77 C 113 94 100 103 80 103 C 60 103 47 94 47 77 Z";
    const hornL = "M 54 57 C 49 41 51 30 57 31 C 62 32 65 44 66 51 Z";
    const hornR = "M 106 57 C 111 41 109 30 103 31 C 98 32 95 44 94 51 Z";
    const bodyPath =
      "M 54 113 C 54 98 65 93 80 93 C 95 93 106 98 106 113 C 106 128 97 135 80 135 C 63 135 54 128 54 113 Z";
    const wingL =
      stage === 0
        ? "M 56 105 Q 40 96 42 114 Q 50 116 56 113 Z"
        : "M 56 103 Q 27 83 32 114 Q 44 118 56 113 Z";
    const wingR =
      stage === 0
        ? "M 104 105 Q 120 96 118 114 Q 110 116 104 113 Z"
        : "M 104 103 Q 133 83 128 114 Q 116 118 104 113 Z";

    return (
      <g>
        <defs>
          <linearGradient id={`${uid}-drg-head`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6ee7b7" />
            <stop offset="100%" stopColor="#10b981" />
          </linearGradient>
          <linearGradient id={`${uid}-drg-body`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#059669" />
          </linearGradient>
        </defs>

        {/* Asinhas */}
        <path d={wingL} fill={stroke} stroke={stroke} strokeWidth="4.5" strokeLinejoin="round" />
        <path d={wingR} fill={stroke} stroke={stroke} strokeWidth="4.5" strokeLinejoin="round" />
        <path d={wingL} fill="#34d399" />
        <path d={wingR} fill="#34d399" />

        {/* Rabo com ponta dourada */}
        <path d="M 103 122 C 126 122 134 106 128 95" fill="none" stroke={stroke} strokeWidth="11" strokeLinecap="round" />
        <path d="M 103 122 C 126 122 134 106 128 95" fill="none" stroke="#10b981" strokeWidth="6.5" strokeLinecap="round" />
        <polygon points="124,93 134,92 131,102" fill="#fde047" stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />

        {/* Corpo + patas */}
        <path d={bodyPath} fill={stroke} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />
        <ellipse cx="64" cy="133" rx="8" ry="5" fill={stroke} stroke={stroke} strokeWidth="4.5" />
        <ellipse cx="96" cy="133" rx="8" ry="5" fill={stroke} stroke={stroke} strokeWidth="4.5" />

        <path d={bodyPath} fill={`url(#${uid}-drg-body)`} />
        <ellipse cx="80" cy="117" rx="15" ry="13.5" fill="#fef08a" />
        <path d="M 69 114 Q 80 118 91 114 M 69 122 Q 80 126 91 122" stroke="#eab308" strokeWidth="1.5" fill="none" opacity="0.65" />
        <ellipse cx="64" cy="133" rx="8" ry="5" fill="#10b981" />
        <ellipse cx="96" cy="133" rx="8" ry="5" fill="#10b981" />

        {/* Cabeça + chifrinhos unificados */}
        <path d={hornL} fill={stroke} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />
        <path d={hornR} fill={stroke} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />
        <path d={headPath} fill={stroke} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />

        <path d={hornL} fill="#fde047" />
        <path d={hornR} fill="#fde047" />
        <path d={headPath} fill={`url(#${uid}-drg-head)`} />

        {/* Narinas */}
        <circle cx="75.5" cy="81.5" r="1.7" fill={stroke} />
        <circle cx="84.5" cy="81.5" r="1.7" fill={stroke} />

        {stage >= 2 && (
          <polygon
            points="80,107 82.4,112.2 88,113 84,117 85,122.5 80,119.8 75,122.5 76,117 72,113 77.6,112.2"
            fill={stage === 3 ? "#fde047" : "#a7f3d0"}
            stroke={stroke}
            strokeWidth="1.2"
          />
        )}

        <EyesAndMouth mood={mood} species={species} />
      </g>
    );
  }

  // Robot (Bip)
  const stroke = "#334155";
  return (
    <g>
      <defs>
        <linearGradient id={`${uid}-rob-head`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </linearGradient>
        <linearGradient id={`${uid}-rob-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#94a3b8" />
        </linearGradient>
      </defs>

      {/* Antena (oculta quando usa chapéu de coroa/boné/mago para nunca atravessar) */}
      {!hideAntennaForHat && (
        <g>
          <line x1="80" y1="48" x2="80" y2="31" stroke={stroke} strokeWidth="4" strokeLinecap="round" />
          <circle
            cx="80"
            cy="28"
            r="5"
            fill={stage >= 2 ? "#fbbf24" : "#38bdf8"}
            stroke={stroke}
            strokeWidth="2.2"
          />
        </g>
      )}

      {/* Corpo + pés (contorno + preenchimento) */}
      <rect x="54" y="96" width="52" height="34" rx="14" fill={stroke} stroke={stroke} strokeWidth="5" />
      <rect x="58" y="128" width="15" height="8" rx="4" fill={stroke} stroke={stroke} strokeWidth="4" />
      <rect x="87" y="128" width="15" height="8" rx="4" fill={stroke} stroke={stroke} strokeWidth="4" />

      <rect x="54" y="96" width="52" height="34" rx="14" fill={`url(#${uid}-rob-body)`} />
      <rect x="58" y="128" width="15" height="8" rx="4" fill="#475569" />
      <rect x="87" y="128" width="15" height="8" rx="4" fill="#475569" />

      {/* Painel do peito */}
      <rect x="65" y="106" width="30" height="16" rx="6" fill="#0f172a" />
      <circle cx="74" cy="114" r="2.8" fill="#22c55e" />
      <circle cx="86" cy="114" r="2.8" fill="#38bdf8" />

      {/* Cabeça + orelhas fone integradas (contorno + preenchimento) */}
      <rect x="41" y="67" width="10" height="20" rx="5" fill={stroke} stroke={stroke} strokeWidth="4.5" />
      <rect x="109" y="67" width="10" height="20" rx="5" fill={stroke} stroke={stroke} strokeWidth="4.5" />
      <rect x="46" y="48" width="68" height="54" rx="20" fill={stroke} stroke={stroke} strokeWidth="5" />

      <rect x="41" y="67" width="10" height="20" rx="5" fill="#0284c7" />
      <rect x="109" y="67" width="10" height="20" rx="5" fill="#0284c7" />
      <rect x="46" y="48" width="68" height="54" rx="20" fill={`url(#${uid}-rob-head)`} />

      {/* Visor */}
      <rect x="53" y="62" width="54" height="31" rx="13" fill="#0f172a" stroke="#475569" strokeWidth="1.5" />

      {stage >= 2 && (
        <polygon
          points="80,108.5 81.8,112 85.5,112.5 82.8,115 83.5,118.8 80,117 76.5,118.8 77.2,115 74.5,112.5 78.2,112"
          fill="#fde047"
        />
      )}

      <EyesAndMouth mood={mood} species={species} />
    </g>
  );
}

/** Capa (parte traseira) e fecho (frente) + óculos com hastes e gravata no pescoço. */
function CapeBackLayer({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <g>
      <path
        d="M 55 98 L 35 135 Q 50 138 62 131 Z"
        fill="#dc2626"
        stroke="#7f1d1d"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M 105 98 L 125 135 Q 110 138 98 131 Z"
        fill="#dc2626"
        stroke="#7f1d1d"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </g>
  );
}

function AccessoryLayer({ accessory }: { accessory?: string | null }) {
  switch (accessory) {
    case "acc_nerd":
      return (
        <g>
          {/* Hastes encaixadas nas laterais da cabeça (x=47 e x=113) */}
          <path d="M 53 74.5 L 46.5 72" stroke="#18181b" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M 107 74.5 L 113.5 72" stroke="#18181b" strokeWidth="2.4" strokeLinecap="round" />
          {/* Lentes centradas exatamente em (64.5, 77) e (95.5, 77) */}
          <rect x="53" y="68" width="23" height="18" rx="6" fill="#e0f2fe" fillOpacity="0.28" stroke="#18181b" strokeWidth="2.4" />
          <rect x="84" y="68" width="23" height="18" rx="6" fill="#e0f2fe" fillOpacity="0.28" stroke="#18181b" strokeWidth="2.4" />
          {/* Ponte curva sobre o nariz */}
          <path d="M 76 75 Q 80 72 84 75" fill="none" stroke="#18181b" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="57" y1="71.5" x2="61.5" y2="75.5" stroke="#ffffff" strokeWidth="1.4" strokeLinecap="round" opacity="0.65" />
          <line x1="88" y1="71.5" x2="92.5" y2="75.5" stroke="#ffffff" strokeWidth="1.4" strokeLinecap="round" opacity="0.65" />
        </g>
      );
    case "acc_shades":
      return (
        <g>
          <path d="M 52.5 74 L 46.5 71.5" stroke="#09090b" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M 107.5 74 L 113.5 71.5" stroke="#09090b" strokeWidth="2.8" strokeLinecap="round" />
          {/* Armação superior contínua estilo wayfarer */}
          <path d="M 52 70 Q 80 68 108 70" fill="none" stroke="#09090b" strokeWidth="3.2" strokeLinecap="round" />
          <rect x="52.5" y="68.5" width="24" height="17" rx="6" fill="#09090b" stroke="#27272a" strokeWidth="1.2" />
          <rect x="83.5" y="68.5" width="24" height="17" rx="6" fill="#09090b" stroke="#27272a" strokeWidth="1.2" />
          <line x1="57" y1="72" x2="63" y2="78" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" opacity="0.45" />
          <line x1="88" y1="72" x2="94" y2="78" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" opacity="0.45" />
        </g>
      );
    case "acc_bowtie":
      return (
        <g transform="translate(80 101.5)">
          <polygon points="0,0 -11.5,-6 -11.5,6" fill="#ec4899" stroke="#831843" strokeWidth="1.8" strokeLinejoin="round" />
          <polygon points="0,0 11.5,-6 11.5,6" fill="#ec4899" stroke="#831843" strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx="0" cy="0" r="3.4" fill="#f472b6" stroke="#831843" strokeWidth="1.6" />
        </g>
      );
    case "acc_cape":
      return (
        <g>
          {/* Fivela dourada no pescoço */}
          <path d="M 60 97 Q 80 105 100 97" fill="none" stroke="#b91c1c" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="80" cy="101.5" r="3.5" fill="#fde047" stroke="#a16207" strokeWidth="1.5" />
        </g>
      );
    default:
      return null;
  }
}

function HatLayer({ hat, species }: { hat?: string | null; species: MascotSpecies }) {
  const crownOffsetY = species === "robot" ? 49 : 48;

  switch (hat) {
    case "hat_cap":
      return (
        <g transform={`translate(80 ${crownOffsetY + 6})`}>
          <path
            d="M -25 2 C -25 -15 -14 -20 0 -20 C 14 -20 25 -15 25 2 Q 0 -4 -25 2 Z"
            fill="#2563eb"
            stroke="#1e3a8a"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <circle cx="0" cy="-20.5" r="2.6" fill="#1d4ed8" stroke="#1e3a8a" strokeWidth="1.5" />
          <circle cx="0" cy="-9" r="3.2" fill="#93c5fd" opacity="0.85" />
          {/* Aba curvada */}
          <path
            d="M -24 1.5 Q 6 -4.5 34 3.5 Q 20 8.5 -24 3.5 Z"
            fill="#1d4ed8"
            stroke="#1e3a8a"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </g>
      );
    case "hat_headband":
      return (
        <g>
          {/* Faixa curvada abraçando exatamente a testa (x=47..113) */}
          <path
            d="M 47 61 Q 80 54 113 61 L 112 68.5 Q 80 61.5 48 68.5 Z"
            fill="#ef4444"
            stroke="#991b1b"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M 48.5 64.5 Q 80 57.5 111.5 64.5" fill="none" stroke="#ffffff" strokeWidth="1.8" opacity="0.8" />
          {/* Nó e pontas esvoaçantes na têmpora direita */}
          <path d="M 113 63 L 124 57 L 122 65 Z" fill="#ef4444" stroke="#991b1b" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M 113 66 L 124 72 L 119 64 Z" fill="#dc2626" stroke="#991b1b" strokeWidth="1.6" strokeLinejoin="round" />
          <circle cx="112.5" cy="64.5" r="3.2" fill="#dc2626" stroke="#991b1b" strokeWidth="1.6" />
        </g>
      );
    case "hat_flower":
      return (
        <g transform="translate(105 53) rotate(12)">
          <ellipse cx="-7" cy="4" rx="5" ry="2.6" transform="rotate(-28 -7 4)" fill="#22c55e" stroke="#15803d" strokeWidth="1.2" />
          <ellipse cx="6" cy="5" rx="5" ry="2.6" transform="rotate(28 6 5)" fill="#22c55e" stroke="#15803d" strokeWidth="1.2" />
          <circle cx="0" cy="-6" r="4.6" fill="#f472b6" stroke="#be185d" strokeWidth="1.2" />
          <circle cx="5.8" cy="-1.5" r="4.6" fill="#f472b6" stroke="#be185d" strokeWidth="1.2" />
          <circle cx="-5.8" cy="-1.5" r="4.6" fill="#f472b6" stroke="#be185d" strokeWidth="1.2" />
          <circle cx="3.6" cy="4.8" r="4.6" fill="#f472b6" stroke="#be185d" strokeWidth="1.2" />
          <circle cx="-3.6" cy="4.8" r="4.6" fill="#f472b6" stroke="#be185d" strokeWidth="1.2" />
          <circle cx="0" cy="0" r="3.8" fill="#fde047" stroke="#ca8a04" strokeWidth="1.1" />
        </g>
      );
    case "hat_headphones":
      return (
        <g>
          {/* Arco abraçando o topo da cabeça */}
          <path
            d="M 45 73 C 45 36 115 36 115 73"
            fill="none"
            stroke="#312e81"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <path
            d="M 45 73 C 45 36 115 36 115 73"
            fill="none"
            stroke="#6366f1"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          {/* Almofadas nas duas laterais em y=77 */}
          <rect x="39.5" y="66" width="10" height="22" rx="5" fill="#4f46e5" stroke="#312e81" strokeWidth="2" />
          <rect x="110.5" y="66" width="10" height="22" rx="5" fill="#4f46e5" stroke="#312e81" strokeWidth="2" />
          <rect x="41.5" y="70" width="3" height="14" rx="1.5" fill="#a5b4fc" opacity="0.7" />
          <rect x="115.5" y="70" width="3" height="14" rx="1.5" fill="#a5b4fc" opacity="0.7" />
        </g>
      );
    case "hat_wizard":
      return (
        <g transform={`translate(80 ${crownOffsetY + 2})`}>
          <path
            d="M -17 2 L 2 -28 Q 5 -31 8 -26 L 17 2 Z"
            fill="#6d28d9"
            stroke="#2e1065"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M -14 -2 Q 0 -5 14 -2" fill="none" stroke="#fbbf24" strokeWidth="3.5" />
          <ellipse cx="0" cy="2" rx="29" ry="5.5" fill="#5b21b6" stroke="#2e1065" strokeWidth="2.2" />
          <circle cx="-3" cy="-13" r="2.2" fill="#fde047" />
          <circle cx="5" cy="-19" r="1.4" fill="#fef08a" />
        </g>
      );
    case "hat_crown":
      return (
        <g transform={`translate(80 ${crownOffsetY + 1})`}>
          <path
            d="M -18 3 L -20 -13 L -9 -4 L 0 -17 L 9 -4 L 20 -13 L 18 3 Q 0 -1 -18 3 Z"
            fill="#facc15"
            stroke="#92400e"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <circle cx="0" cy="-4.5" r="2.5" fill="#ef4444" />
          <circle cx="-11" cy="-2.5" r="1.8" fill="#38bdf8" />
          <circle cx="11" cy="-2.5" r="1.8" fill="#38bdf8" />
        </g>
      );
    default:
      return null;
  }
}

export function MascotAvatar({
  species,
  stage,
  mood,
  hat,
  accessory,
  backdrop = "backdrop_morning",
  animation = "idle",
  className = "h-28 w-28",
}: MascotAvatarProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");

  const animClass =
    animation === "celebrate"
      ? "animate-mascot-bounce"
      : animation === "hurt"
        ? "animate-mascot-shake"
        : "animate-mascot-float";

  const scale = stage === 0 ? 0.91 : stage === 1 ? 0.96 : stage === 2 ? 1.0 : 1.04;
  const stageTransform = `translate(80 138) scale(${scale}) translate(-80 -138)`;

  return (
    <svg
      viewBox="0 0 160 160"
      className={`overflow-hidden rounded-2xl ${className}`}
      role="img"
      aria-label={`Mascote ${species}`}
    >
      <BackdropLayer backdrop={backdrop ?? "backdrop_morning"} uid={uid} />

      {/* Aura Lendária (estágio 3) */}
      {stage === 3 && (
        <circle
          cx="80"
          cy="90"
          r="53"
          fill="none"
          stroke="#fde047"
          strokeWidth="3.5"
          strokeDasharray="8 6"
          className="animate-aura-pulse"
        />
      )}

      {/* Sombra fixa no chão (não pula junto com o mascote) */}
      <ellipse cx="80" cy="139" rx={33 * scale} ry={6 * scale} fill="#000000" opacity="0.16" />

      <g className={animClass} style={{ transformOrigin: "80px 104px" }}>
        <g transform={stageTransform}>
          <CapeBackLayer active={accessory === "acc_cape"} />
          <SpeciesBody species={species} stage={stage} mood={mood} hat={hat} uid={uid} />
          <AccessoryLayer accessory={accessory} />
          <HatLayer hat={hat} species={species} />
        </g>
      </g>
    </svg>
  );
}
