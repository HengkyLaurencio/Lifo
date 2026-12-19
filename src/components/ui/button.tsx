import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  // Lifo Button: pill 44px; "sm" looks 34px but still takes a 44px tap
  "group/button inline-flex shrink-0 items-center justify-center gap-2 rounded-full border text-sm font-bold whitespace-nowrap transition-[color,background-color,border-color,opacity,scale] duration-150 ease-out select-none not-disabled:active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-45 aria-invalid:border-negative [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        // neutral
        default: "border-edge bg-transparent text-ink hover:bg-sunken",
        // one per screen
        primary: "border-action bg-action text-on-action hover:border-action-hover hover:bg-action-hover",
        soft: "border-transparent bg-brand-soft text-brand-ink hover:bg-brand hover:text-on-brand",
        ghost: "border-transparent hover:bg-sunken",
        destructive: "border-transparent bg-negative text-on-negative hover:opacity-90",
        link: "border-transparent text-ink underline decoration-orange decoration-[3px] underline-offset-4",
      },
      size: {
        default: "h-11 px-5",
        sm: "tap relative h-[34px] px-[15px] [&_svg:not([class*='size-'])]:size-4",
        icon: "size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
