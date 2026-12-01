import React from "react";

export interface FunWindoLogoProps {
  /**
   * "light" renders light wordmark typography for dark Midnight Navy / Plum headers.
   * "dark" renders dark ink wordmark typography for bright Ivory / Slate surfaces.
   */
  variant?: "light" | "dark";
  showTagline?: boolean;
  size?: "sm" | "md" | "lg";
  iconOnly?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: {
    mark: 28,
    wordmarkClass: "text-lg tracking-tight",
    taglineClass: "text-[10px] tracking-[0.12em]",
    gapClass: "gap-2",
  },
  md: {
    mark: 36,
    wordmarkClass: "text-xl sm:text-2xl tracking-tight",
    taglineClass: "text-[11px] tracking-[0.14em]",
    gapClass: "gap-2.5",
  },
  lg: {
    mark: 44,
    wordmarkClass: "text-2xl sm:text-3xl tracking-tight",
    taglineClass: "text-xs tracking-[0.15em]",
    gapClass: "gap-3",
  },
} as const;

export function FunWindoLogo({
  variant = "dark",
  showTagline = false,
  size = "md",
  iconOnly = false,
  className = "",
}: FunWindoLogoProps) {
  const isLight = variant === "light";
  const scale = SIZE_MAP[size];

  const portalFrameFill = isLight ? "#1D4ED8" : "#1D4ED8";
  const portalArchStroke = isLight ? "#93C5FD" : "#1E40AF";
  const primaryTextClass = isLight ? "text-white" : "text-[#090F24]";
  const accentTextClass = isLight ? "text-[#93C5FD]" : "text-[#1D4ED8]";
  const taglineTextClass = isLight ? "text-[#E2B74B]" : "text-[#475569]";

  return (
    <span
      className={`inline-flex items-center select-none ${scale.gapClass} ${className}`.trim()}
    >
      <svg
        width={scale.mark}
        height={scale.mark}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Midnight portal silhouette */}
        <rect width="40" height="40" rx="11" fill="#090F24" />
        {/* Royal Blue architectural window arch */}
        <path
          d="M10 31V18C10 12.477 14.477 8 20 8C25.523 8 30 12.477 30 18V31H10Z"
          fill={portalFrameFill}
          stroke={portalArchStroke}
          strokeWidth="1.5"
        />
        {/* Sunset Orange celebratory horizon inside the window */}
        <path
          d="M12.5 30V24.5C12.5 20.358 15.858 17 20 17C24.142 17 27.5 20.358 27.5 24.5V30H12.5Z"
          fill="#F97316"
        />
        {/* Champagne Gold threshold sill & North Star spark */}
        <path
          d="M9 31.25H31"
          stroke="#E2B74B"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M20 11L20.85 13.15L23 14L20.85 14.85L20 17L19.15 14.85L17 14L19.15 13.15L20 11Z"
          fill="#FFFFFF"
        />
        {/* Crisp white sill reflection */}
        <path
          d="M14.5 27.5H25.5"
          stroke="#FFF7ED"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>

      {!iconOnly && (
        <span className="flex flex-col leading-none">
          <span
            className={`font-display font-bold ${scale.wordmarkClass} ${primaryTextClass}`}
          >
            Fun
            <span className={accentTextClass}>Windo</span>
            <span className="text-[#F97316]">.</span>
          </span>
          {showTagline && (
            <span
              className={`mt-1 font-sans font-medium ${scale.taglineClass} ${taglineTextClass}`}
            >
              Luxury Is Finding You.
            </span>
          )}
        </span>
      )}
    </span>
  );
}

export default FunWindoLogo;
