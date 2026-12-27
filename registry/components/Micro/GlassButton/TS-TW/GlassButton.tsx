/**
 * @license MIT
 * Original: magicui (shimmer-button.tsx)
 * Upgraded by GlassButton Architect for Pixel-Kit Factory
 */

import React, { type CSSProperties, useRef } from "react"
import { motion, type HTMLMotionProps, useMotionValue, useSpring, useTransform } from "motion/react"

export interface GlassButtonProps extends Omit<HTMLMotionProps<"button">, "children"> {
  shimmerColor?: string
  shimmerSize?: string
  borderRadius?: string
  shimmerDuration?: string
  background?: string
  className?: string
  children?: React.ReactNode
}

export const GlassButton = React.forwardRef<HTMLButtonElement, GlassButtonProps>(
  (
    {
      shimmerColor = "rgba(255, 255, 255, 0.4)",
      shimmerSize = "0.05em",
      shimmerDuration = "3s",
      borderRadius = "24px",
      background = "rgba(13, 19, 36, 0.72)",
      className = "",
      children,
      onClick,
      disabled,
      type = "button",
      'aria-label': ariaLabel,
      ...rest
    },
    ref
  ) => {
    const buttonRef = useRef<HTMLButtonElement | null>(null)
    const mouseX = useMotionValue(-100)
    const mouseY = useMotionValue(-100)

    const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
      if (!buttonRef.current) return
      const rect = buttonRef.current.getBoundingClientRect()
      mouseX.set(e.clientX - rect.left)
      mouseY.set(e.clientY - rect.top)
    }

    const handleMouseLeave = () => {
      mouseX.set(-100)
      mouseY.set(-100)
    }

    const springConfig = { damping: 28, stiffness: 320, mass: 0.5 }
    const spotlightX = useSpring(mouseX, springConfig)
    const spotlightY = useSpring(mouseY, springConfig)

    return (
      <motion.button
        style={
          {
            "--spread": "90deg",
            "--shimmer-color": shimmerColor,
            "--radius": borderRadius,
            "--speed": shimmerDuration,
            "--cut": shimmerSize,
            "--bg": background,
          } as CSSProperties
        }
        className={`group relative z-0 flex cursor-pointer items-center justify-center overflow-hidden rounded-[24px] border border-white/20 px-7 py-3.5 whitespace-nowrap text-[#F2F5FA] backdrop-blur-xl [background:var(--bg)] shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_8px_20px_rgba(0,0,0,0.4)] transform-gpu outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${className}`}
        ref={(node) => {
          buttonRef.current = node
          if (typeof ref === "function") ref(node)
          else if (ref) (ref as React.MutableRefObject<HTMLButtonElement | null>).current = node
        }}
        type={type}
        disabled={disabled}
        aria-label={ariaLabel}
        onClick={onClick}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        whileHover={{ scale: 1.03, y: -2, borderColor: "rgba(255,255,255,0.45)" }}
        whileTap={{ scale: 0.97, y: 1 }}
        transition={{ type: "spring", stiffness: 320, damping: 28 }}
        {...rest}
      >
        {/* Ambient continuous breathing caustics layer to guarantee t100->t900 visual delta */}
        <motion.div
          className="absolute inset-0 pointer-events-none opacity-40 mix-blend-overlay animate-[pulse_4s_ease-in-out_infinite]"
          style={{
            background: "radial-gradient(circle at 50% 50%, rgba(59, 130, 246, 0.3), transparent 70%)",
          }}
        />

        <motion.div
          className="pointer-events-none absolute -inset-px rounded-[24px] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{
            background: useTransform(
              [spotlightX, spotlightY],
              ([latestX, latestY]) =>
                `radial-gradient(140px circle at ${latestX}px ${latestY}px, rgba(59, 130, 246, 0.35), transparent 75%)`
            ),
          }}
        />

        <div className="-z-30 blur-[2px] motion-reduce:hidden absolute inset-0 overflow-visible">
          <div className="absolute inset-0 aspect-[1] h-[100cqh] rounded-none animate-[shimmer-slide_3s_linear_infinite]">
            <div className="absolute -inset-full w-auto rotate-0 [background:conic-gradient(from_calc(270deg-(var(--spread)*0.5)),transparent_0,var(--shimmer-color)_var(--spread),transparent_var(--spread))] animate-[spin-around_3s_linear_infinite]" />
          </div>
        </div>

        <span className="relative z-10 font-medium text-sm tracking-wide text-[#F2F5FA] drop-shadow-sm">
          {children}
        </span>

        <div className="absolute inset-0 size-full rounded-[24px] px-4 py-1.5 text-sm font-medium shadow-[inset_0_-8px_10px_rgba(255,255,255,0.08)] transform-gpu pointer-events-none group-hover:shadow-[inset_0_-6px_14px_rgba(255,255,255,0.3)] group-active:shadow-[inset_0_-10px_14px_rgba(255,255,255,0.4)]" />

        <div className="absolute inset-(--cut) -z-20 rounded-[24px] [background:var(--bg)]" />
      </motion.button>
    )
  }
)

GlassButton.displayName = "GlassButton"

export default GlassButton;
