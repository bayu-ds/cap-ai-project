import cds from "@sap/cds";
import BaseService from "./base-service.js";
import { BadRequestError } from "./utils/error.js";
import { getCurrentTimestamp } from "./utils/common.js";
// import { OllamaEmbeddings, ChatOllama } from "@langchain/ollama";
import { ChatOllama } from "@langchain/ollama";
import { HumanMessage, SystemMessage, AIMessage, ToolMessage } from "@langchain/core/messages";
import { pipeline, env } from "@huggingface/transformers";

import { getAiConfig, getTools } from "./utils/ai-tools.js";

const config = getAiConfig();

// Set cache directory to ephemeral /tmp storage in BTP Cloud Foundry
env.cacheDir = "/tmp/.cache";

let extractor = null;

/**
 * Loads and caches the Transformers.js feature-extraction pipeline.
 * @returns {Promise<Function>} The cached embedding extraction pipeline.
 */
async function getEmbeddingExtractor() {
  if (!extractor) {
    extractor = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
  }
  return extractor;
}

/**
 * Handles chat requests, document retrieval, model orchestration, and conversation persistence.
 */
export default class ChatService extends BaseService {
  /** Database table containing document chunks and their embeddings. */
  TABLE_DOC_CHUNK = "COM_PROJECTS_GEN_AI_DOCUMENTCHUNK";
  /** Column containing each document chunk's vector embedding. */
  EMBEDDING_COLUMN = "EMBEDDING";
  /** Column containing the text of each document chunk. */
  CONTENT_COLUMN = "TEXTCHUNK";

  /** Registers chat-related handlers and initializes the base service. */
  async init() {
    this.logger = cds.log("chat-service");
    this.logger.info("Chat service initialized");

    const { getChatResponse, getUserAuth } = this.operations;

    this.on(getUserAuth, this.getUserAuthHandler.bind(this));
    this.on(getChatResponse, this.getChatResponseHandler.bind(this));

    return super.init();
  }

  /**
   * Returns the authenticated user's identity and role-based access information.
   * @returns {{roles: *, userId: *, isAdmin: *, isFileAdmin: *}} Authentication details for the current user.
   */
  async getUserAuthHandler() {
    const auth = cds.context?.auth || {};

    return {
      roles: auth.roles,
      userId: auth.userId,
      isAdmin: auth.isAdmin,
      isFileAdmin: auth.isFileAdmin
    };
  }

  /**
   * Retrieves relevant document context, orchestrates a chat response, and saves it.
   * @param {object} req CAP request containing conversation, message, user, and query data.
   * @returns {Promise<object|undefined>} The assistant response, or no response when using SQLite.
   */
  async getChatResponseHandler(req) {
    this.logger.info("Get chat response handler invoked");
    const { conversationId, messageId, messageTime, userId, userQuery, aiChatModel } = req.data;

    try {
      // ollama need comunication to server host, which is depend on network connectivity
      // initialize the Ollama embeddings model
      // const embeddingModel = new OllamaEmbeddings({
      //   model: config.embeddingModel,
      //   baseUrl: config.baseUrl,
      //   ...(config.ollama.apiKey && {
      //     headers: { Authorization: `Bearer ${config.ollama.apiKey}` }
      //   })
      // });

      // // Generate embedding for the user query
      // const embedding = await embeddingModel.embedQuery(userQuery);

      //Change the embedding process from ollama to huggingface
      // hugging face transformer run in btp memory, the resoure
      // downloaded when deployed to CF
      const embeddingModel = await getEmbeddingExtractor();

      // Generate embedding for the user query (384 dimensions)
      const output = await embeddingModel(userQuery, {
        pooling: "mean",
        normalize: true
      });
      const embedding = Array.from(output.data);

      if (cds.env.requires.db.kind === "sqlite") {
        this.logger.warn(
          "SQLite does not support vector similarity search. Returning empty response."
        );
        return;
      }

      //Perform native vector similarity search on SAP HANA Cloud
      // HANA uses COSINE_SIMILARITY and TO_REAL_VECTOR for REAL_VECTOR columns
      const similarityQuery = `
        SELECT ${this.CONTENT_COLUMN} AS PAGE_CONTENT 
        FROM ${this.TABLE_DOC_CHUNK} 
        ORDER BY COSINE_SIMILARITY(${this.EMBEDDING_COLUMN}, TO_REAL_VECTOR(?)) DESC 
        LIMIT 5
      `;
      const similaritySearchResults = await cds.run(similarityQuery, [JSON.stringify(embedding)]);
      const similarContent = similaritySearchResults.map((obj) => obj.PAGE_CONTENT);

      const memoryContext = await this.storeRetrieveMessage(
        conversationId,
        messageId,
        messageTime,
        userId,
        userQuery
      );

      // Get response from Ollama chat model augmented with RAG context & memory
      const orchestrationResponse = await this.getOrchestrationChatResponse(
        req,
        userQuery,
        similarContent,
        memoryContext,
        aiChatModel
      );

      const chatCompletionResponse = {
        role: "assistant",
        content: orchestrationResponse
      };

      const responseTimestamp = getCurrentTimestamp();
      const msgId = cds.utils.uuid();
      await this.storeModelResponse(
        conversationId,
        responseTimestamp,
        chatCompletionResponse,
        msgId
      );

      return {
        role: chatCompletionResponse.role,
        content: chatCompletionResponse.content,
        messageTime: responseTimestamp,
        messageId: msgId,
        additionalContents: null
      };
    } catch (err) {
      return this.rejectWithError(
        req,
        new BadRequestError(err instanceof Error ? err.message : String(err))
      );
    }
  }

  /**
   * Loads prior conversation messages, creates a conversation if needed, and stores the user message.
   * @param {string} conversationId Conversation identifier.
   * @param {string} messageId User message identifier.
   * @param {string|Date} messageTime User message creation time.
   * @param {string} userId User identifier.
   * @param {string} userQuery User's message text.
   * @returns {Promise<object[]>} Messages previously stored in the conversation.
   */
  async storeRetrieveMessage(conversationId, messageId, messageTime, userId, userQuery) {
    const { Conversation, Message } = this.entities;
    let messageHistory = [];

    try {
      const isConversationPresent = !!(await SELECT.one
        .from(Conversation)
        .where({ ID: conversationId }));

      if (isConversationPresent) {
        this.logger.info(`Retrieving messages for conversation id: ${conversationId}`);
        messageHistory = await SELECT.from(Message)
          .where({
            conversation_ID: conversationId
          })
          .orderBy("creationTime");
      } else {
        this.logger.info(`Inserting new conversation for conversation id: ${conversationId}`);
        const conversationEntry = {
          ID: conversationId,
          userId: userId,
          creationTime: getCurrentTimestamp(),
          lastUpdateTime: getCurrentTimestamp(),
          title: userQuery
        };

        await INSERT.into(Conversation).entries(conversationEntry);
      }
      const messageRecord = {
        conversation_ID: conversationId,
        ID: messageId,
        role: "user",
        content: userQuery,
        creationTime: messageTime
      };
      await this.insertMessage(messageRecord, conversationId, messageTime);

      return messageHistory;
    } catch (err) {
      this.logger.error("Error retrieving message history:", err);
      throw err;
    }
  }

  /**
   * Persists a message and updates its conversation's last-update time.
   * @param {object} messageRecord Message data to insert.
   * @param {string} conversationId Conversation identifier.
   * @param {string|Date} messageTime Message creation time.
   * @returns {Promise<void>}
   */
  async insertMessage(messageRecord, conversationId, messageTime) {
    const { Conversation, Message } = this.entities;

    this.logger.info(`Inserting new message for conversation id: ${conversationId}`);
    await INSERT.into(Message).entries(messageRecord);
    await UPDATE(Conversation)
      .set({
        lastUpdateTime: messageTime
      })
      .where({
        ID: conversationId
      });
  }

  /**
   * Invokes the chat model with retrieved context, conversation history, and available tools.
   * @param {object} req CAP request used to create request-scoped tools.
   * @param {string} query Current user query.
   * @param {string[]} similarContent Relevant document chunks.
   * @param {object[]} history Previously stored conversation messages.
   * @param {string} [aiChatModel] Optional Ollama chat model override.
   * @returns {Promise<*>} The chat model's response content.
   */
  async getOrchestrationChatResponse(req, query, similarContent, history, aiChatModel) {
    const chatModel = new ChatOllama({
      baseUrl: config.ollama.baseUrl,
      model: aiChatModel || config.ollama.chatModel,
      temperature: 0.1,
      ...(config.ollama.apiKey && { headers: { Authorization: `Bearer ${config.ollama.apiKey}` } })
    });

    // Build system instructions with context chunks
    const contextText =
      similarContent && similarContent.length > 0
        ? similarContent.join("\n\n")
        : "No specific context available.";

    const systemPrompt = `You are a direct, professional enterprise AI assistant.
- You have access to internal company policy documents (via Context) and external Northwind sales data (via tools).
- If the user asks about company policies or regulations, answer strictly from the provided Context. If the Context does not contain the answer, state that clearly without guessing.
- For general queries that do not require generating a file, answer directly and concisely using your own knowledge base.
- When you use a data tool (such as Northwind), synthesize the returned data into a clean, natural response. NEVER output raw tool JSON, never print tool execution logs, and never use meta-phrases like "This response indicates that..." or "Tool response shows". Format monetary or large numeric amounts with thousand separators.

File Generation Rules:
- You can ONLY generate PDF files. You cannot generate or export any other file formats (including Word/DOCX, Excel/XLSX, CSV, PowerPoint/PPTX, Markdown, TXT, JSON, XML, or ZIP files).
- If the user asks to generate, export, or create any non-PDF file or document format, politely decline in plain text (no JSON block) and let them know you can only generate PDF files—offering to create a PDF version instead if they would like.
- Only when the user explicitly asks to create or generate a PDF, output a single fenced \`\`\`json code block matching this structure:
  {"pages":[{"orientation":"portrait","content":[{"type":"text","text":"Title","size":18},{"type":"text","text":"Summary line","size":12},{"type":"table","columns":[{"text":"Col 1","width":150},{"text":"Col 2","width":150}],"rows":[{"cells":[{"text":"Val 1"},{"text":"Val 2"}]}]}]}]}
- Keep PDF content concise and bounded to avoid repetition loops: use at most 1–2 pages and at most 5–6 table rows or text blocks.
- When the user asks for "random" or "sample" PDF data, generate distinct, realistic sample entries—never repeat identical rows or long repetitive filler strings.
- Do not wrap non-PDF answers or polite refusals in the PDF JSON schema.

Context:
\`\`\`
${contextText}
\`\`\``;

    // Assemble message stack for LangChain
    const messages = [new SystemMessage(systemPrompt)];

    if (history && Array.isArray(history)) {
      for (const msg of history) {
        if (msg.role === "user") {
          messages.push(new HumanMessage(msg.content));
        } else if (msg.role === "assistant") {
          messages.push(new AIMessage(msg.content));
        }
      }
    }

    // Append current user prompt
    messages.push(new HumanMessage(query));

    // Heuristic: Only bind tools if the query is related to business, orders, sales, or metrics
    const businessKeywords = [
      "order",
      "sale",
      "region",
      "metric",
      "northwind",
      "top",
      "total",
      "statistic"
    ];
    const queryLower = query.toLowerCase();
    const needsTools = businessKeywords.some((keyword) => queryLower.includes(keyword));

    let response;

    if (needsTools) {
      this.logger.info("Business intent detected. Binding tools for orchestration...");
      const { tools, toolMap } = getTools(req);
      const chatModelWithTools = chatModel.bindTools(tools);

      response = await chatModelWithTools.invoke(messages);

      if (response.tool_calls && response.tool_calls.length > 0) {
        messages.push(response);

        for (const toolCall of response.tool_calls) {
          const selectedTool = toolMap[toolCall.name];
          if (selectedTool) {
            this.logger.info(`Executing tool [${toolCall.name}] with arguments:`, toolCall.args);
            const rawResult = await selectedTool.invoke(toolCall.args);

            const payload =
              rawResult && typeof rawResult === "object" && "content" in rawResult
                ? rawResult.content
                : rawResult;

            const stringContent =
              typeof payload === "string" ? payload : JSON.stringify(payload ?? "No data returned");

            messages.push(
              new ToolMessage({
                content: stringContent,
                tool_call_id: toolCall.id || toolCall.name
              })
            );
          }
        }

        response = await chatModelWithTools.invoke(messages);
      }
    } else {
      this.logger.info("General query detected. Invoking model without tools.");
      response = await chatModel.invoke(messages);
    }

    return response.content;
  }

  /**
   * Persists the assistant's response in the conversation.
   * @param {string} conversationId Conversation identifier.
   * @param {string|Date} messageTime Assistant message creation time.
   * @param {{role: string, content: *}} chatRagResponse Assistant response to store.
   * @param {string} msgId Assistant message identifier.
   * @returns {Promise<void>}
   */
  async storeModelResponse(conversationId, messageTime, chatRagResponse, msgId) {
    try {
      const aiResponse = {
        conversation_ID: conversationId,
        ID: msgId,
        role: chatRagResponse.role,
        content: chatRagResponse.content,
        creationTime: messageTime
      };

      await this.insertMessage(aiResponse, conversationId, messageTime);
    } catch (err) {
      this.logger.error("Error handling memory post RAG response:", err);
      throw err;
    }
  }
}
