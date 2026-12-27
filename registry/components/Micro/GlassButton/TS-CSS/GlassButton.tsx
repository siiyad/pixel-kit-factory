/**
 * @license MIT
 * Original: magicui (shimmer-button.tsx)
 * Upgraded by GlassButton Architect for Pixel-Kit Factory
 */

import React, { type CSSProperties, useRef } from "react"
import { motion, type HTMLMotionProps, useMotionValue, useSpring, useTransform } from "motion/react"
import "./GlassButton.css"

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
        className={`glass-button-root ${className}`}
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
        <motion.div
          className="glass-button-caustic"
          style={{
            background: "radial-gradient(circle at 50% 50%, rgba(59, 130, 246, 0.3), transparent 70%)",
          }}
        />

        <motion.div
          className="glass-button-spotlight"
          style={{
            background: useTransform(
              [spotlightX, spotlightY],
              ([latestX, latestY]) =>
                `radial-gradient(140px circle at ${latestX}px ${latestY}px, rgba(59, 130, 246, 0.35), transparent 75%)`
            ),
          }}
        />

        <div className="glass-button-shimmer-wrap motion-reduce:hidden">
          <div className="glass-button-shimmer-track">
            <div className="glass-button-shimmer-gradient" />
          </div>
        </div>

        <span className="glass-button-label">
          {children}
        </span>

        <div className="glass-button-inner-shadow" />

        <div className="glass-button-cutout" />
      </motion.button>
    )
  }
)

GlassButton.displayName = "GlassButton"

export default GlassButton;
