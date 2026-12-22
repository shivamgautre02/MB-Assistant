export function Avatar({ name, phone }: { name: string | null; phone: string }) {
  // First letter of the first two words; WhatsApp names often start with an emoji or a symbol.
  const initials =
    name
      ?.split(/\s+/)
      .map((word) => word.match(/\p{L}/u)?.[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || phone.slice(-2);
  return (
    <span
      aria-hidden
      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-white"
    >
      {initials}
    </span>
  );
}
