import dotenv from "dotenv";

dotenv.config();

export const config = {
  // Server
  port: parseInt(process.env.PORT || "3001", 10),
  nodeEnv: process.env.NODE_ENV || "development",

  // OpenAI
  openaiApiKey: process.env.OPENAI_API_KEY || "",
  openaiChatModel: process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini",
  openaiEmbeddingModel: process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small",
  embeddingDimensions: parseInt(process.env.EMBEDDING_DIMENSIONS || "1024", 10),

  // Pinecone
  pineconeApiKey: process.env.PINECONE_API_KEY || "",
  pineconeIndexName: process.env.PINECONE_INDEX_NAME || "financials-index",

  // MongoDB
  mongoUri: process.env.MONGO_URI || "mongodb://localhost:27017",
  mongoDb: process.env.MONGO_DB || "financials_indexing",

  // Document Processing (legacy)
  chunkSize: parseInt(process.env.CHUNK_SIZE || "1000", 10),
  chunkOverlap: parseInt(process.env.CHUNK_OVERLAP || "200", 10),

  // Embedding batching
  embedBatchSize: parseInt(process.env.EMBED_BATCH_SIZE || "50", 10),

  // RAPTOR Configuration
  raptorLongSectionTokens: parseInt(process.env.RAPTOR_LONG_SECTION_TOKENS || "2000", 10),
  raptorMinSectionTokens: parseInt(process.env.RAPTOR_MIN_SECTION_TOKENS || "500", 10),
  raptorMaxDepth: parseInt(process.env.RAPTOR_MAX_DEPTH || "3", 10),
  raptorTargetClusters: parseInt(process.env.RAPTOR_TARGET_CLUSTERS || "4", 10),

  // Feature Flags
  flags: {
    multivector: process.env.FLAG_MULTIVECTOR !== "false", // enabled by default
    raptor: process.env.FLAG_RAPTOR === "true", // disabled by default (expensive)
  },
} as const;

// Alias for compatibility with the new indexing code
export const env = {
  PORT: config.port,
  NODE_ENV: config.nodeEnv,
  OPENAI_API_KEY: config.openaiApiKey,
  OPENAI_CHAT_MODEL: config.openaiChatModel,
  OPENAI_EMBEDDING_MODEL: config.openaiEmbeddingModel,
  EMBEDDING_DIMENSIONS: config.embeddingDimensions,
  PINECONE_API_KEY: config.pineconeApiKey,
  PINECONE_INDEX_NAME: config.pineconeIndexName,
  MONGO_URI: config.mongoUri,
  MONGO_DB: config.mongoDb,
  EMBED_BATCH_SIZE: config.embedBatchSize,
  RAPTOR_LONG_SECTION_TOKENS: config.raptorLongSectionTokens,
  RAPTOR_MIN_SECTION_TOKENS: config.raptorMinSectionTokens,
  RAPTOR_MAX_DEPTH: config.raptorMaxDepth,
  RAPTOR_TARGET_CLUSTERS: config.raptorTargetClusters,
  flags: config.flags,
} as const;

export function validateConfig(): void {
  const requiredKeys: (keyof typeof config)[] = [
    "openaiApiKey",
    "pineconeApiKey",
    "pineconeIndexName",
  ];

  const missingKeys = requiredKeys.filter((key) => {
    const value = config[key];
    return typeof value === "string" && !value;
  });

  if (missingKeys.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missingKeys.join(", ")}\n` +
        `Please check your .env file and ensure all required values are set.`
    );
  }
}
