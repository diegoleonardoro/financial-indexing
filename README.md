# Financial Indexing

 document indexing system inteded for financial filings and documents. The system extracts, structures, and embeds financial documents (particularly SEC EDGAR filings) to enable AI-powered semantic search and retrieval.

## Overview

This system provides two indexing pipelines:

1. **Legacy Document Processing**: Handles general document uploads (PDF, TXT, DOCX, MD) with basic chunking and embedding
2. **SEC Filing Indexing**: Specialized pipeline for financial filings with parsing, enrichment strategies, and structured data extraction

The backend uses a dual-storage architecture:
- **MongoDB**: Stores complete document metadata, all content pieces (chunks, tables, summaries, facts), and indexing plans
- **Pinecone**: Stores vector embeddings for semantic search


## Backend Architecture

### Core Components

#### 1. **Document Store (MongoDB)**
 stores all document content and metadata:

- **`parents` Collection**: Document-level metadata
  - Document ID, source URL, filename, content hash (for deduplication)
  - Document profile (type, size, section count)
  - Indexing plan (which strategies were used)
  - Statistics (chunks, tables, facts counts)

- **`children` Collection**: All content pieces extracted from documents
  - **`chunk`**: Original text paragraphs
  - **`table`**: Extracted table data
  - **`summary`**: LLM-generated section summaries (MultiVector)
  - **`hint`**: One-sentence retrieval hints (MultiVector)
  - **`raptor_node`**: Hierarchical cluster summaries (RAPTOR)

- **`facts` Collection**: Structured iXBRL financial data
  - XBRL tag names, values, units, periods, entities

#### 2. **Vector Store (Pinecone)**
Stores embeddings for semantic search:
- Only selected child types (based on indexing plan) are embedded
- Each vector includes metadata payload for filtering and tracing
- Enables similarity search across all indexed documents

#### 3. **Indexing Engine**
The orchestration layer that processes documents through a deterministic pipeline:

**SEC Filing Pipeline:**
1. **Fetch**: Downloads content from URL or processes uploaded file
2. **Fingerprint**: Generates SHA-256 hash for deduplication
3. **Parse**: Extracts chunks, tables, and iXBRL facts from HTML/iXBRL
4. **Profile**: Measures document (size, sections, complexity)
5. **Plan**: Determines indexing strategy (MultiVector, RAPTOR)
6. **Enrich**: Generates summaries/hints (MultiVector) or hierarchical trees (RAPTOR)
7. **Embed**: Converts selected content to vectors
8. **Store**: Saves to MongoDB and Pinecone

**Legacy Pipeline:**
1. **Load**: Extracts text using LangChain loaders
2. **Split**: Chunks text with RecursiveCharacterTextSplitter
3. **Embed**: Generates embeddings
4. **Store**: Saves to Pinecone

### Indexing Strategies

#### MultiVector
Creates additional "views" of document sections to improve retrieval:
- **Summary**: Compact, faithful representation of each section
- **Hint**: One-sentence listing of key topics and terms
- Enabled by default for filings (`docType === "filing"`)

#### RAPTOR (Recursive Abstractive Processing for Tree-Organized Retrieval)
Builds hierarchical tree structures for long sections:
- Clusters related chunks using k-means
- Creates summary nodes at each level
- Builds multi-level tree (up to `maxDepth`)
- Only enabled for sections with `longestSectionTokens >= 2000`
- Restricted to specific sections (MD&A, Risk Factors, Notes, etc.)

### Deterministic Planning

The system uses **deterministic indexing plans** - the same document always gets the same plan:

- **Profile-based**: Document measurements (size, type, complexity) drive decisions
- **No randomness**: Same input → same output

Example plan decision:
```typescript
if (docType === "filing" && longestSectionTokens >= 2000) {
  enable RAPTOR
  embed: ["chunk", "table", "summary", "hint", "raptor_node"]
} else if (docType === "filing") {
  enable MultiVector only
  embed: ["chunk", "table", "summary", "hint"]
} else {
  basic indexing
  embed: ["chunk", "table"]
}
```

### Data Flow

```
Raw Document (HTML/iXBRL)
1.
Parse → { chunks, tables, facts }
2.
Profile → { docType, size, sections }
3.
Plan → { multivector: true, raptor: false, embed: [...] }
4.
Embed selected children

```

### Deduplication
- Content-based hashing (SHA-256) prevents re-indexing identical documents
- Returns existing document ID if hash matches

### Structured Extraction
- Preserves document hierarchy (sections, subsections)
- Extracts tables as structured data
- Parses iXBRL facts with full context (periods, units, entities)

### Intelligent Enrichment
- **MultiVector**: Adds retrieval-friendly summaries and hints
- **RAPTOR**: Builds hierarchical trees for complex sections
- Strategies are automatically enabled based on document characteristics

### Metadata Preservation
- Full provenance tracking (source URL, section paths, order)
- Enables filtering and citation
- Supports audit trails

## Technology Stack

**Backend:**
- Node.js / TypeScript
- Express.js
- MongoDB (document store)
- Pinecone (vector database)
- OpenAI 
- LangChain (document processing)
- Cheerio (HTML parsing)

**Frontend:**
- React / TypeScript
- Vite
- Lucide React (icons)

