import { SOSO_WHATSAPP_URL } from "@/lib/social";

/** Soso's avatar: a friendly original chat-bubble face (not a brand logo). */
export function SosoAvatar({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        d="M12 3C6.7 3 2.4 6.5 2.4 10.9c0 2.1 1 4 2.7 5.4L4.3 21l4.6-1.7c1 .3 2 .4 3.1.4 5.3 0 9.6-3.5 9.6-7.8S17.3 3 12 3Z"
        fill="currentColor"
      />
      <circle cx="9" cy="11" r="1.15" fill="#ffffff" />
      <circle cx="15" cy="11" r="1.15" fill="#ffffff" />
      <path
        d="M8.8 13.6c1 1 5.4 1 6.4 0"
        fill="none"
        stroke="#ffffff"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Floating "Chat with Soso" button — opens a WhatsApp chat with the bot.
 * Sits above the mobile bottom nav on small screens, bottom-right on desktop. */
export default function SosoChat() {
  return (
    <a
      href={SOSO_WHATSAPP_URL}
      target="_blank"
      rel="noopener noreferrer"
      data-source="soso-fab"
      aria-label="Chat with Soso on WhatsApp"
      className="fixed bottom-24 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-3 text-sm font-bold text-[#04210f] shadow-lg transition hover:bg-[#1ebe5b] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366] focus-visible:ring-offset-2 motion-reduce:transition-none md:bottom-6"
    >
      <SosoAvatar className="h-6 w-6" />
      <span className="hidden sm:inline">Chat with Soso</span>
    </a>
  );
}
