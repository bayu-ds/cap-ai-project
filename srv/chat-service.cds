using {com.projects.gen.ai as sch} from '../db/gen-ai';

@requires: 'authenticated-user'
service ChatService {
    @restrict: [{
        grant: [
            'READ',
            'WRITE',
            'DELETE'
        ],
        where: 'userId = $user' // only user can see and delete their own coversation
    }]
    entity Conversation as projection on sch.Conversation;

    entity Message      as projection on sch.Message;

    type RagResponse_AdditionalContents {
        score       : String;
        pageContent : String;
    }

    type RagResponse {
        role               : String;
        content            : String;
        messageTime        : String;
        messageId          : String;
        additionalContents : array of RagResponse_AdditionalContents;
    }

    type UserAuthInfo {
        roles       : array of String;
        userId      : String;
        isAdmin     : Boolean;
        isFileAdmin : Boolean;
    };

    action   getChatResponse(conversationId: String, messageId: String, messageTime: Timestamp, userId: String, userQuery: String, aiChatModel: String) returns RagResponse;

    function getUserAuth()                                                                                                                              returns UserAuthInfo;
}
