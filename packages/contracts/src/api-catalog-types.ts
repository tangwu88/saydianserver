type ApiCatalogFieldContract = {
  status: string;
  requestSchema: unknown;
  requestExample: unknown;
  responseSchema: unknown;
  responseExample: unknown;
  contentType: string;
  source: string;
  note?: string;
  notes?: string;
  query?: Readonly<Record<string, unknown>>;
};

export type ApiCatalog = {
  schemaVersion: 3;
  routes: readonly {
    key: string;
    method: string;
    path: string;
    auth: string;
    roles: readonly string[];
    parameters: readonly {
      in: string;
      name: string;
      type: string;
      optional: boolean;
    }[];
    envelope: "v2" | "raw-or-legacy";
    source: string;
    summary: string;
    request: string;
    response: string;
    dependency: string;
    successStatus: number;
    contract: ApiCatalogFieldContract;
  }[];
};
