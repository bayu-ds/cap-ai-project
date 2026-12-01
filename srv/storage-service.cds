using {com.projects.gen.ai as sch} from '../db/gen-ai';

@requires: 'authenticated-user'
service StorageService {

    entity DocumentChunk as
        projection on sch.DocumentChunk
        excluding {
            embedding
        };

    @restrict: [{
        grant: [
            'READ',
            'WRITE',
            'DELETE',
            'UPDATE'
        ],
        to   : [
            'Admin',
            'FileAdmin'
        ]
    }]
    entity Files         as projection on sch.Files;

    @restrict: [{
        grant: 'EXECUTE',
        to   : [
            'Admin',
            'FileAdmin'
        ]
    }]
    action storeEmbeddings(uuid: String)  returns String;

    @restrict: [{
        grant: 'EXECUTE',
        to   : [
            'Admin',
            'FileAdmin'
        ]
    }]
    action deleteEmbeddings(uuid: String) returns String;
}
