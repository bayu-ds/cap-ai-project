Welcome to CAP RAG Agent Project.

## Getting Started

1. Clone this repo.
2. Open terminal in root of this repo.
3. Install node modules using `npm install`
4. Install component for apps router `npm install --prefix app/router`


## Hybrid testing

1. Connect to subaccount:
   - `cf api <subaccount-endpoint>` (if you have multiple organization)
   - `cf login --sso`
2. Create service binding for hybrid testing
   - `cds bind -2 ai_pro-db:hybrid-test`
   - `cds bind -2 ai_pro-destination:hybrid-test`
   - `cds bind -2 ai_pro-ias:hybrid-test`
3. Start your HANA DB instance only it stopped.


## Run Hybrid Testing

- Open 1st terminal and run `cds bind --exec -- npm start --prefix app/router`.
- Open 2nd terminal and run `cds watch --profile hybrid`
- Login with your IAS user.


## Demo


## Attachment

sample BDS Corps Company Profile
[BDS Corp Company Profile.pdf](https://github.com/user-attachments/files/36081002/BDS.Corp.Company.Profile.pdf)

## Reference
https://docs.langchain.com/oss/javascript/langchain/chunking
https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2
https://community.databricks.com/t5/technical-blog/the-ultimate-guide-to-chunking-strategies-for-rag-applications/ba-p/113089
https://www.researchgate.net/publication/394594247_The_Effect_of_Chunk_Size_on_the_RAG_Performance

https://docs.langchain.com/oss/python/integrations/vectorstores/sap_hanavector
https://help.sap.com/docs/HANA_CLOUD_DATABASE_CN/29ae8839a4dc492788d0749181dc4df2/063e1366a7d54735b98b2513ea4a88c9.html?locale=en-US&version=2025_1_QRC

