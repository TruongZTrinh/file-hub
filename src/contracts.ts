export type FileKind = "Images" | "Video" | "Documents" | "Archives" | "Other";
export interface IndexedFile {
  id: string;
  name: string;
  bytes: number;
  modified: number;
  kind: FileKind;
  digest?: string;
}
export interface RenameChange {
  from: string;
  to: string;
  bytes: number;
  modified: number;
  conflict?: string;
}
export interface RenamePlan {
  id: string;
  changes: RenameChange[];
}
export interface FileState {
  operationCancelled?: boolean;
  root: string | null;
  files: IndexedFile[];
  scannedAt?: string;
  notice: string;
  busy: boolean;
  undoCount: number;
}
export interface FileBridge {
  choose(): Promise<FileState>;
  state(): Promise<FileState>;
  scan(): Promise<FileState>;
  hash(): Promise<FileState>;
  cancel(): Promise<void>;
  preview(
    ids: string[],
    mode: "normalize" | "number",
    prefix: string,
  ): Promise<RenamePlan>;
  apply(id: string): Promise<FileState>;
  undo(): Promise<FileState>;
}
declare global {
  interface Window {
    files: FileBridge;
  }
}
