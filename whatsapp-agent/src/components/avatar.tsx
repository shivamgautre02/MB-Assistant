export function Avatar({ name, phone }: { name: string | null; phone: string }) {
  const initials = name
    ? name.trim().split(/\s+/).slice(0, 2).map((word) => [...word][0]).join("").toUpperCase()
    : phone.slice(-2);
  return (
    <span
      aria-hidden
      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-white"
    >
      {initials}
    </span>
  );
}
