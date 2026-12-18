import React from "react";
import { motion } from "framer-motion";

export default function CandlelightScene({ isPlaying, intensity }) {
  return (
    <div className="relative w-full h-full flex items-center justify-center overflow-hidden select-none">
      {/* Ambient Warm Candlelight Radial Aura */}
      <motion.div
        animate={{
          scale: isPlaying ? [1, 1.08 + intensity * 0.25, 1] : 1,
          opacity: isPlaying ? [0.45, 0.75, 0.45] : 0.3,
        }}
        transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
        className="absolute w-[420px] h-[420px] rounded-full bg-gradient-to-tr from-amber-600/30 via-orange-400/20 to-cyan-500/10 blur-3xl pointer-events-none"
      />

      {/* Futuristic Cyber-Grid Floor Horizon */}
      <div className="absolute bottom-0 w-full h-36 bg-gradient-to-t from-amber-950/30 via-slate-950/80 to-transparent border-t border-amber-500/20 backdrop-blur-sm" />

      {/* Floating Glowing Dust Motes */}
      {[...Array(12)].map((_, i) => (
        <div
          key={i}
          className="animate-particle absolute w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_8px_#fbbf24]"
          style={{
            left: `${30 + (i * 4) % 40}%`,
            bottom: `${18 + (i * 7) % 30}%`,
            animationDelay: `${i * 0.5}s`,
          }}
        />
      ))}

      {/* Main Artistic Vector Scene: Lady Sitting in Front of Candlelight */}
      <svg
        viewBox="0 0 500 400"
        className="relative z-10 w-full max-w-lg drop-shadow-[0_0_25px_rgba(251,191,36,0.2)]"
      >
        <defs>
          {/* Warm Rim Light on the Lady's Face & Silhouette */}
          <linearGradient id="rimLight" x1="100%" y1="50%" x2="0%" y2="50%">
            <stop offset="0%" stopColor="#fde68a" stopOpacity="0.95" />
            <stop offset="35%" stopColor="#d97706" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#0f172a" stopOpacity="0.95" />
          </linearGradient>

          {/* Flame Gradient */}
          <radialGradient id="flameGlow" cx="50%" cy="60%" r="50%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="40%" stopColor="#fde047" />
            <stop offset="80%" stopColor="#f97316" />
            <stop offset="100%" stopColor="#ea580c" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Futuristic Holographic Halo Ring Behind Her */}
        <circle
          cx="185"
          cy="180"
          r="115"
          fill="none"
          stroke="rgba(56, 189, 248, 0.25)"
          strokeWidth="1"
          strokeDasharray="6 6"
        />
        <circle
          cx="185"
          cy="180"
          r="102"
          fill="none"
          stroke="rgba(251, 191, 36, 0.25)"
          strokeWidth="1.5"
        />

        {/* Silhouette of Lady Sitting Gracefully (Profile Facing Candle) */}
        <g transform="translate(40, 35)">
          {/* Flowing Hair Back */}
          <path
            d="M135,75 C100,85 88,135 95,195 C100,235 80,260 75,285 L145,285 Z"
            fill="#090d16"
          />
          {/* Head & Profile Facing Right */}
          <path
            d="M145,72 C168,72 182,88 182,108 C182,116 187,121 189,124 C189,127 184,129 183,131 C185,134 184,138 181,140 C183,143 181,148 175,150 C168,152 162,152 158,162 L132,162 C130,140 122,120 122,102 C122,82 132,72 145,72 Z"
            fill="url(#rimLight)"
          />
          {/* Seated Posture, Shoulders & Flowing Dress */}
          <path
            d="M132,160 C115,175 105,215 110,265 C112,285 135,295 175,295 L235,295 C242,295 245,285 235,278 L185,255 C178,225 175,195 162,162 Z"
            fill="url(#rimLight)"
          />
          {/* Delicate Hands Resting Near Knees */}
          <path
            d="M168,205 C185,222 202,240 218,248 C224,251 222,258 214,257 C195,252 175,235 160,218 Z"
            fill="#fbbf24"
            opacity="0.85"
          />
        </g>

        {/* Minimalist Futuristic Table / Pedestal */}
        <rect x="295" y="275" width="90" height="4" rx="2" fill="#38bdf8" opacity="0.6" />
        <line x1="340" y1="279" x2="340" y2="335" stroke="#1e293b" strokeWidth="4" />

        {/* Sleek Glass & Cyber-Gold Candle Holder */}
        <rect x="326" y="215" width="28" height="60" rx="4" fill="#1e293b" stroke="#fbbf24" strokeWidth="1.2" />
        <rect x="330" y="220" width="20" height="50" rx="2" fill="#fef3c7" opacity="0.9" />
        {/* Candle Wick */}
        <line x1="340" y1="215" x2="340" y2="206" stroke="#78350f" strokeWidth="2" />

        {/* Animated Flickering Candle Flame */}
        <g className="animate-candle">
          {/* Outer Glow */}
          <circle cx="340" cy="192" r="28" fill="url(#flameGlow)" opacity="0.45" />
          {/* Inner Flame */}
          <path
            d="M340,168 C350,183 352,198 340,206 C328,198 330,183 340,168 Z"
            fill="url(#flameGlow)"
          />
          {/* White-Hot Core */}
          <ellipse cx="340" cy="196" rx="3.5" ry="7" fill="#ffffff" />
        </g>
      </svg>
    </div>
  );
}