function optional(name: string): string | undefined {
  const v = process.env[name];
  return v && v.length > 0 ? v : undefined;
}

// Getters, not eager fields. On Cloudflare, Worker bindings are copied onto
// process.env at the start of a request, after modules have already loaded.
export const env = {
  get appName() {
    return process.env.NEXT_PUBLIC_APP_NAME || "Revenue & Cost Intelligence";
  },
  get authTrustHost() {
    return (process.env.AUTH_TRUST_HOST ?? "false") === "true";
  },
  get azureAdClientId() {
    return optional("AZURE_AD_CLIENT_ID");
  },
  get azureAdClientSecret() {
    return optional("AZURE_AD_CLIENT_SECRET");
  },
  get azureAdTenantId() {
    return optional("AZURE_AD_TENANT_ID");
  },
  get authSecret() {
    return optional("AUTH_SECRET") || optional("NEXTAUTH_SECRET");
  },
};

export function requiredEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var: ${name}`);
  return v;
}
