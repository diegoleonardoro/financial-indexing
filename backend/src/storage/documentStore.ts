// src/storage/documentStore.ts
import { MongoClient, Collection, Db } from "mongodb";
import { env } from "../config/environment.js";
import { logger } from "../observability/logger.js";

export type ChildKind = "chunk" | "table" | "summary" | "hint" | "raptor_node";

export type DocumentProfile = {
  docType: "filing" | "html" | "unknown";
  hasIxbrl: boolean;
  hasTables: boolean;
  totalChars: number;
  totalTokensEst: number;
  sectionCount: number;
  longestSectionTokens: number;
};

export type IndexingPlan = {
  multivector: { enabled: boolean };
  raptor: {
    enabled: boolean;
    allowSections: string[];
    minSectionTokens: number;
    maxDepth: number;
    targetClusters: number;
  };
  embed: { kinds: ChildKind[] };
};

export type ParentRecord = {
  parentId: string;
  sourceUrl?: string;
  filename?: string;
  contentHash: string;
  createdAt: Date;
  indexedAt?: Date;
  meta: Record<string, string | undefined>;
  profile: DocumentProfile;
  indexingPlan: IndexingPlan;
  stats: { chunks: number; tables: number; facts: number };
};

export type ChildRecord = {
  id: string;
  parentId: string;
  kind: ChildKind;
  sectionPath: string;
  order: number;
  text: string;
  // RAPTOR nodes point down to leaf child ids
  childIds?: string[];
  anchors?: { nodeId?: string; tag?: string };
};

export type FactRecord = {
  id: string;
  parentId: string;
  name?: string;
  valueRaw: string;
  valueNum?: number;
  unit?: string;
  unitRef?: string;
  contextRef?: string;
  periodStart?: string;
  periodEnd?: string;
  instant?: string;
  entity?: string;
};

/**
 * DocumentStore is the "truth archive."
 * Pinecone points; MongoDB proves.
 * We store: parent metadata, children (chunks/tables/summaries/nodes), and facts.
 */
export class DocumentStore {
  private client: MongoClient;
  private db!: Db;
  private parents!: Collection<ParentRecord>;
  private children!: Collection<ChildRecord>;
  private facts!: Collection<FactRecord>;
  private connected = false;

  constructor() {
    this.client = new MongoClient(env.MONGO_URI);
  }

  async connect(): Promise<void> {
    if (this.connected) return;

    await this.client.connect();
    this.db = this.client.db(env.MONGO_DB);

    this.parents = this.db.collection<ParentRecord>("parents");
    this.children = this.db.collection<ChildRecord>("children");
    this.facts = this.db.collection<FactRecord>("facts");

    // Indexes make enterprise-scale feel crisp.
    await this.parents.createIndex({ contentHash: 1 }, { unique: true });
    await this.parents.createIndex({ parentId: 1 }, { unique: true });
    await this.children.createIndex({ parentId: 1, kind: 1, order: 1 });
    await this.children.createIndex({ id: 1 });
    await this.facts.createIndex({ parentId: 1, name: 1 });

    this.connected = true;
    logger.info({ db: env.MONGO_DB }, "DocumentStore connected to MongoDB");
  }

  async findParentByHash(contentHash: string): Promise<ParentRecord | null> {
    return this.parents.findOne({ contentHash });
  }

  async findParentById(parentId: string): Promise<ParentRecord | null> {
    return this.parents.findOne({ parentId });
  }

  async insertParent(record: ParentRecord): Promise<void> {
    await this.parents.insertOne(record);
  }

  async markIndexed(parentId: string, indexedAt: Date): Promise<void> {
    await this.parents.updateOne({ parentId }, { $set: { indexedAt } });
  }

  async insertChildren(parentId: string, kids: ChildRecord[]): Promise<void> {
    if (!kids.length) return;
    await this.children.insertMany(kids.map((k) => ({ ...k, parentId })));
  }

  async insertFacts(parentId: string, facts: FactRecord[]): Promise<void> {
    if (!facts.length) return;
    await this.facts.insertMany(facts.map((f) => ({ ...f, parentId })));
  }

  async listChildren(parentId: string, kinds: ChildKind[]): Promise<ChildRecord[]> {
    return this.children.find({ parentId, kind: { $in: kinds } }).sort({ order: 1 }).toArray();
  }

  async getChildrenByIds(parentId: string, ids: string[]): Promise<ChildRecord[]> {
    const docs = await this.children.find({ parentId, id: { $in: ids } }).toArray();
    const byId = new Map(docs.map((d) => [d.id, d]));
    return ids.map((id) => byId.get(id)).filter(Boolean) as ChildRecord[];
  }

  async listChildrenForEmbedding(parentId: string, plan: IndexingPlan): Promise<ChildRecord[]> {
    return this.listChildren(parentId, plan.embed.kinds);
  }

  async listParents(limit = 100): Promise<ParentRecord[]> {
    return this.parents.find().sort({ createdAt: -1 }).limit(limit).toArray();
  }

  async getStats(): Promise<{ parents: number; children: number; facts: number }> {
    const [parents, children, facts] = await Promise.all([
      this.parents.countDocuments(),
      this.children.countDocuments(),
      this.facts.countDocuments(),
    ]);
    return { parents, children, facts };
  }

  isConnected(): boolean {
    return this.connected;
  }

  async close(): Promise<void> {
    await this.client.close();
    this.connected = false;
  }
}

// Singleton instance
export const documentStore = new DocumentStore();

