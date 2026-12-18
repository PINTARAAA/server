export const WHATSAPP_TRANSPORT = Symbol('WHATSAPP_TRANSPORT');

export interface OutgoingWhatsApp {
  phone: string;
  text: string;
}

export interface WhatsAppTransport {
  send(message: OutgoingWhatsApp): Promise<void>;
}
