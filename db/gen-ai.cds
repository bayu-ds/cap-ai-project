using {cuid, managed} from '@sap/cds/common';

namespace com.projects.gen.ai;


entity Conversation : cuid {
    userId         : String(50);
    creationTime   : Timestamp;
    lastUpdateTime : Timestamp;
    title          : String;

    message        : Composition of many Message
                         on message.conversation = $self;
}

entity Message : cuid {
    role         : String(20);
    content      : LargeString;
    creationTime : Timestamp;

    conversation : Association to Conversation;
}

entity DocumentChunk : cuid, managed {
    textChunk      : LargeString;
    metadataColumn : LargeString;
    embedding      : Vector; //Vector(1536) for openAI, Ollama nomic-embed-texst outputs 768
//remove vector dimension, This lets you insert vectors of any dimension.
}

entity Files : cuid, managed {
    @Core.MediaType: mediaType  @Core.ContentDisposition.Filename: fileName
    content             : LargeBinary;

    @Core.IsMediaType: true
    mediaType           : String;
    fileName            : String;
    size                : Integer;
    isEbeddingGenerated : Boolean default false;
}
