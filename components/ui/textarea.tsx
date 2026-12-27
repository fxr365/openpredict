import * as React from "react"
import { cn } from "cn"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn("flex field-sizing-content min-h-16 w-full rounded-lg border border-input py-2.5 bg-card px-3.5 text-base transition-colors placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive", className)}
      {...props}
    />
  )
}

export { Textarea }
