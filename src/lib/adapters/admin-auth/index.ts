export type AdminIdentity = Readonly<{ id: string; role: "admin" | "maker" }>;

export interface AdminAuth {
  session(token: string | undefined): Promise<AdminIdentity | null>;
  begin(): Promise<URL>;
  complete(request: Request): Promise<AdminIdentity>;
}
