import cds from "@sap/cds";
import BaseService from "./base-service.js";
import { BadRequestError } from "./utils/error.js";
import { getTempLocalPath, deleteFile, writeFileSync } from "./utils/common.js";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { PDFDocument } from "pdf-lib";
import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
// import { OllamaEmbeddings } from "@langchain/ollama";
import { getAiConfig } from "./utils/ai-tools.js";
import { pipeline, env } from "@huggingface/transformers";

const config = getAiConfig();

// Set cache directory to ephemeral /tmp storage in BTP Cloud Foundry
env.cacheDir = "/tmp/.cache";

/**
 * Collects a readable stream's data into a single buffer.
 * @param {NodeJS.ReadableStream} stream Stream to consume.
 * @returns {Promise<Buffer>} The concatenated stream contents.
 */
const getBufferStream = (stream) => {
  return new Promise((resolve) => {
    const buff = [];
    stream.on("data", (chunk) => {
      buff.push(chunk);
    });

    stream.on("end", () => {
      resolve(Buffer.concat(buff));
    });
  });
};

let extractor = null;

/**
 * Loads and caches the Transformers.js feature-extraction pipeline.
 * @returns {Promise<Function>} The cached embedding extraction pipeline.
 */
async function getEmbeddingExtractor() {
  if (!extractor) {
    // Using a lightweight, high-performance model optimized for Node.js / BTP
    extractor = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
  }
  return extractor;
}

/**
 * Handles document embedding generation and deletion.
 * @extends BaseService
 */
export default class StorageService extends BaseService {
  /** Registers storage handlers and initializes the base service. */
  async init() {
    this.logger = cds.log("storage-service");
    this.logger.info("Storage service initialized");

    const { storeEmbeddings, deleteEmbeddings } = this.operations;

    this.on(storeEmbeddings, this.storeEmbeddingsHandler.bind(this));
    this.on(deleteEmbeddings, this.deleteEmbeddingsHandler.bind(this));
    return super.init();
  }

  /**
   * Loads a persisted PDF, splits it into text chunks, generates embeddings, and stores them.
   * @param {object} req CAP request containing the persisted document UUID in `data.uuid`.
   * @returns {Promise<void>} Resolves when embeddings are stored; rejects the request on failure.
   */
  async storeEmbeddingsHandler(req) {
    this.logger.info("Store embeddings handler invoked");

    const { uuid } = req.data;
    const db = await cds.connect.to("db");
    const { Files, DocumentChunk } = db.entities;
    let tempFilePath = "";

    const isDocumentExisted = !!(await SELECT.one.from(Files).where({ ID: uuid }));
    if (!isDocumentExisted) {
      return this.rejectWithError(
        req,
        new BadRequestError(`Document with uuid:  ${uuid} not yet persisted in database!`)
      );
    }

    try {
      const { content } = await SELECT.one.from(Files).where({ ID: uuid }).columns("content");

      if (!content) {
        return this.rejectWithError(req, new BadRequestError("File content is empty"));
      }

      const { fileName } = (await SELECT.one.from(Files, uuid).columns("fileName")) || {};
      tempFilePath = getTempLocalPath(fileName);

      const pdfBuffer = await getBufferStream(content);
      const pdfDoc = await PDFDocument.create();
      const bufPdfDoc = await PDFDocument.load(pdfBuffer);
      const pages = await pdfDoc.copyPages(bufPdfDoc, bufPdfDoc.getPageIndices());

      pages.forEach((page) => pdfDoc.addPage(page));

      const pdfData = await pdfDoc.save();
      writeFileSync(tempFilePath, pdfData);

      this.logger.info("Stored PDF document to temporary file:", tempFilePath);

      // Delete existing document chunks for the given uuid
      await DELETE.from(DocumentChunk);

      // Load and split the document using LangChain
      const loader = new PDFLoader(tempFilePath);
      const document = await loader.load();

      this.logger.info("Splitting the document into text chunks.");
      const splitter = new RecursiveCharacterTextSplitter({
        chunkSize: config.chunking.chunkSize || 1500,
        chunkOverlap: config.chunking.chunkOverlap || 150,
        addStartIndex: true
      });

      const textChunks = await splitter.splitDocuments(document);
      this.logger.info("Loading Transformers.js embedding model...");
      const embeddingModel = await getEmbeddingExtractor();

      // Loop through chunks and generate vector embeddings
      this.logger.info("Creating embeddings with Transformers.js");
      for (const chunk of textChunks) {
        const output = await embeddingModel(chunk.pageContent, {
          pooling: "mean",
          normalize: true
        });

        //Extract the 1D array of 384 floats
        const embeddingArray = output.tolist()[0];

        //Convert the array to a JSON string for TO_REAL_VECTOR()
        const vectorString = JSON.stringify(embeddingArray);
        const chunkId = cds.utils.uuid();

        //Execute raw SQL against the physical HDI table name ("COM_PROJECTS_GEN_AI_DOCUMENTCHUNK")
        await cds.run(
          `INSERT INTO "COM_PROJECTS_GEN_AI_DOCUMENTCHUNK" ("ID", "TEXTCHUNK", "METADATACOLUMN", "EMBEDDING") VALUES (?, ?, ?, TO_REAL_VECTOR(?))`,
          [chunkId, chunk.pageContent, fileName, vectorString]
        );
      }

      this.logger.info("Updating file embedding generation status.");
      await UPDATE(Files).set({ isEbeddingGenerated: false });
      await UPDATE(Files).set({ isEbeddingGenerated: true }).where({ ID: uuid });

      return "Embedding generated successfully";
    } catch (err) {
      return this.rejectWithError(
        req,
        new BadRequestError(err instanceof Error ? err.message : String(err))
      );
    } finally {
      // Clean up temporary file
      if (tempFilePath) {
        deleteFile(tempFilePath);
        this.logger.info("Temporary file deleted:", tempFilePath);
      }
    }
  }

  /**
   * Deletes all stored document chunks and embeddings.
   * @param {object} req CAP request used to report failures.
   * @returns {Promise<string|undefined>} A success message, or undefined when the request is rejected.
   */
  async deleteEmbeddingsHandler(req) {
    this.logger.info("Delete embeddings handler invoked");
    const { uuid } = req.data;
    try {
      const { DocumentChunk, Files } = this.entities;
      await DELETE.from(DocumentChunk);
      await UPDATE(Files).set({ isEbeddingGenerated: false }).where({ ID: uuid });
      return "Deleted successfully...";
    } catch (err) {
      return this.rejectWithError(
        req,
        new BadRequestError(err instanceof Error ? err.message : String(err))
      );
    }
  }
}
