export interface EmailMessage {
  to: string;
  template: "invitation" | "notice";
  locale: "es" | "en";
  url: string;
}

export interface EmailTransport {
  send(message: EmailMessage): Promise<void>;
}

export async function deliverEmail(
  enabled: boolean,
  message: EmailMessage,
  transport?: EmailTransport,
): Promise<"disabled" | "sent"> {
  if (!enabled) return "disabled";
  if (!transport) throw new Error("EMAIL_TRANSPORT_REQUIRED");
  await transport.send(message);
  return "sent";
}
