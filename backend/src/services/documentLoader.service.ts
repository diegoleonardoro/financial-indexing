import { TextLoader } from "langchain/document_loaders/fs/text";
import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
import { DocxLoader } from "@langchain/community/document_loaders/fs/docx";
import { Document } from "@langchain/core/documents";
import path from "path";

export type SupportedFileType = "txt" | "pdf" | "docx" | "md";

/**
 * Service responsible for loading documents and extracting text content.
 * Supports multiple file formats: TXT, PDF, DOCX, and Markdown.
 */
export class DocumentLoaderService {
  private static readonly SUPPORTED_EXTENSIONS: Record<string, SupportedFileType> = {
    ".txt": "txt",
    ".pdf": "pdf",
    ".docx": "docx",
    ".md": "md",
  };

  /**
   * Determines if a file extension is supported
   */
  static isSupported(filePath: string): boolean {
    const ext = path.extname(filePath).toLowerCase();
    return ext in this.SUPPORTED_EXTENSIONS;
  }

  /**
   * Gets the file type from a file path
   */
  static getFileType(filePath: string): SupportedFileType | null {
    const ext = path.extname(filePath).toLowerCase();
    return this.SUPPORTED_EXTENSIONS[ext] || null;
  }

  /**
   * Loads a document from the file system and extracts its text content.
   * 
   * @param filePath - Path to the document file
   * @returns Array of Document objects containing text and metadata
   */
  async loadDocument(filePath: string): Promise<Document[]> {
    console.log("\n🔍 [DEBUG - DocumentLoader] ================================");
    console.log(`   📁 File path: ${filePath}`);
    console.log(`   📏 File extension: ${path.extname(filePath)}`);
    
    const fileType = DocumentLoaderService.getFileType(filePath);
    console.log(`   📄 Detected file type: ${fileType}`);

    if (!fileType) {
      const supportedTypes = Object.keys(DocumentLoaderService.SUPPORTED_EXTENSIONS).join(", ");
      console.log(`   ❌ ERROR: Unsupported file type!`);
      throw new Error(
        `Unsupported file type: ${path.extname(filePath)}. Supported types: ${supportedTypes}`
      );
    }

    console.log(`   🔧 Creating loader for type: ${fileType}`);
    const loader = this.createLoader(filePath, fileType);
    
    console.log(`   ⏳ Loading document content...`);
    const startTime = Date.now();
    const documents = await loader.load();
    const loadTime = Date.now() - startTime;
    
    console.log(`   ✅ Document loaded in ${loadTime}ms`);
    console.log(`   📊 Number of document sections: ${documents.length}`);
    
    // Log content preview for each document section
    documents.forEach((doc, index) => {
      const preview = doc.pageContent.substring(0, 200).replace(/\n/g, "\\n");
      console.log(`   📝 Section ${index + 1} preview: "${preview}..."`);
      console.log(`   📏 Section ${index + 1} length: ${doc.pageContent.length} characters`);
    });

    // Enrich documents with additional metadata
    const enrichedDocs = documents.map((doc) => ({
      ...doc,
      metadata: {
        ...doc.metadata,
        source: filePath,
        filename: path.basename(filePath),
        fileType,
        loadedAt: new Date().toISOString(),
      },
    }));
    
    console.log(`   🏷️  Added metadata: filename=${path.basename(filePath)}, fileType=${fileType}`);
    console.log("🔍 [DEBUG - DocumentLoader] ================================\n");
    
    return enrichedDocs;
  }

  /**
   * Creates the appropriate loader based on file type
   */
  private createLoader(filePath: string, fileType: SupportedFileType) {
    switch (fileType) {
      case "txt":
      case "md":
        return new TextLoader(filePath);
      case "pdf":
        return new PDFLoader(filePath);
      case "docx":
        return new DocxLoader(filePath);
      default:
        throw new Error(`No loader available for file type: ${fileType}`);
    }
  }

  /**
   * Gets a list of supported file extensions
   */
  static getSupportedExtensions(): string[] {
    return Object.keys(this.SUPPORTED_EXTENSIONS);
  }
}

export const documentLoaderService = new DocumentLoaderService();

