export interface Device {
  fingerprint: string;
  name: string;
  host: string;
  port: number;
  seenAt?: number;
}
export interface TransferFile {
  name: string;
  size: number;
  sha256: string;
}
export interface TransferOffer {
  files: TransferFile[];
  text?: string;
  watchId?: string;
}
export interface PairReview {
  id: string;
  device: Device;
  code: string;
  direction: "in" | "out";
  approved: boolean;
  expires: number;
}
export interface TransferJob {
  id: string;
  peer: string;
  direction: "in" | "out";
  offer: TransferOffer;
  status:
    | "waiting"
    | "ready"
    | "transferring"
    | "complete"
    | "rejected"
    | "cancelled"
    | "error";
  bytes: number;
  total: number;
  date: number;
  error?: string;
  saved?: string[];
}
export interface TransferState {
  autoReceivePeers: string[];
  enabled: boolean;
  device: Device;
  addresses: string[];
  destination: string | null;
  nearby: Device[];
  peers: Device[];
  pairs: PairReview[];
  jobs: TransferJob[];
  notice: string;
}
export interface PairingQr {
  address: string;
  expires: number;
  payload: string;
}
export interface TransferBridge {
  feedbackTimeout(): Promise<number>;
  autoReceive(fingerprint: string, enabled: boolean): Promise<void>;
  pairingQr(address: string): Promise<PairingQr>;
  copyText(id: string): Promise<void>;
  state(): Promise<TransferState>;
  enable(value: boolean): Promise<void>;
  destination(): Promise<void>;
  discover(): Promise<void>;
  connect(address: string): Promise<void>;
  pair(fingerprint: string): Promise<void>;
  confirmPair(id: string, accept: boolean): Promise<void>;
  forget(fingerprint: string): Promise<void>;
  files(fingerprint: string): Promise<void>;
  text(fingerprint: string, text: string): Promise<void>;
  approve(id: string, accept: boolean): Promise<void>;
  cancel(id: string): Promise<void>;
  retry(id: string): Promise<void>;
}

declare global {
  interface Window {
    transfers: TransferBridge;
  }
}
