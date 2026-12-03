# Practical Session 2. Design and Implementation of a REST API

## 1 Purpose of the Work

The purpose of the work is the study of the principles of designing a RESTful API using the DSLKit project, a diagram-as-code web editor whose theme matches the SaaS direction and the future course project. To reach it, three linked resources are designed, CRUD and extra operations are implemented for them, and input validation, one error format and an API description are added. Variant 100 (number 26 in the group list) is even, so the request journal is kept in a database table, not in a file, and a request is recorded in it before the action. The data of the resources is kept in in-memory arrays, as the task requires. The source code is placed in the repository {{meta:repository}}, branch {{meta:branch}}.

To reach the purpose, the following tasks are solved: the resources of the subject area and the links between them are defined, the methods and addresses of the operations are chosen, the rules of input validation and one error format are described, roles with a real answer 403 are implemented, a request journal with a record before the action is organized, the API description in the OpenAPI format and a reference of the operations are prepared, and the requests are checked in Postman, from a browser and by automatic tests.

The work is carried out on the Node.js platform of version 22 or newer with the Express 5 framework. The data of the resources is kept in memory, the request journal is placed in an SQLite database through the built-in module `node:sqlite`, so no extra packages for the database are needed. All limits of length, page size, body size and request rate are moved to the separate file `limits.json`.

The results of the work are confirmed by automatic tests whose code coverage is 100 percent and by the figures of the Postman, browser and console windows. The report consists of the brief theory, the course of the work, the answers to the control questions 25, 26 and 27, the conclusion and six appendices with listings. Each of these tasks is checked by a separate group of tests. The DSLKit project is chosen because its theme, a diagram-as-code editor, matches the SaaS direction, and the resources of users, projects and diagrams form the base of the future course project.

The order of the sections of the report follows the order of the work.

## 2 Brief Theory

**Resources and methods.** REST describes the subject area as a set of resources with plural addresses, for example `/api/diagrams`. Operations are expressed by HTTP methods: `GET` reads, `POST` creates, `PUT` replaces a record entirely, `PATCH` changes some fields, `DELETE` removes. The methods `GET`, `PUT` and `DELETE` are idempotent: repeating the request does not change the result.

**Status codes.** Code 200 means success, 201 creation with a `Location` header, 204 success without a body, 400 a client error in the request, 403 a refusal of the right to act, 404 a missing record, 409 a conflict with the current state of the data, 413 a body that is too large, 429 too frequent requests, 500 a server failure.

**Data validation.** The server does not trust the client: required fields, types, length and allowed values are checked before writing, and an error answer has one format.

**Request journal.** For an even variant the journal is kept in a database table. A record of the request is written before the action, so with an unavailable journal the action is not carried out and the answer 500 is returned to the client.

**Constraints of the REST architecture.** The interaction is built without state on the server side: every request holds all the information needed to carry it out, and the uniform interface rests on the addresses of resources, the HTTP methods and the representation of data in the JSON format. Answers can be cached, for which the headers `ETag` and `If-Match` are used.

**Lists.** For large collections pages, sorting, search and filters by fields are used. The parameters are passed in the query string, and the answer holds an array of records and data about the page, for example the total number of records.

**Roles and rights.** The code 401 means the absence of a verified identity, and the code 403 a refusal of the right to act for a known identity. The order of the checks matters: first it is found out whether the record exists (404), then the rights (403), and only after that the request body is validated.

**Consistency of data.** Concurrent requests can change the same records, so the result of conflicting operations has to be definite: one of the allowed codes (201, 404 or 409), and not a server failure and not a record without a parent.

## 3 Course of the Work

The work is carried out in the following order: the resources and endpoints are designed, data validation, roles and the request journal are added, the error pages and the API documentation are described, after which the requests are checked in Postman, from a browser and by automatic tests. The subsections follow the order of execution.

### 3.1 API design

Three linked resources are chosen: users `users`, projects `projects` and diagrams `diagrams`. A user owns projects and a project contains diagrams.

The fields and validation rules are collected in table 1.

Table 1 – API resources and fields

| Resource | Fields |
| --- | --- |
| `users` | `name`, `email`, `role` (`owner`, `editor`, `viewer`) |
| `projects` | `name`, `description`, `ownerId` |
| `diagrams` | `title`, `notation`, `code`, `projectId`, `status` (`draft`, `published`) |

Every record has the service fields `id` and `createdAt`, which a client cannot change. The data of the resources is kept in in-memory arrays, as the task requires, so after a server restart the initial records are restored: two users, two projects and three diagrams. The request journal is kept in the table `request_log` of an SQLite database.

The files of the project and their purpose are listed in table 2.

Table 2 – Files of the project of practical session No. 2

| File | Purpose |
| --- | --- |
| `src/app.js` | Schemas, middleware, routes, errors |
| `src/resource.js` | Common resource routes and lists |
| `src/validation.js` | Body validation by a schema |
| `src/store.js` | Array storage and the initial records |
| `src/server.js`, `src/start.js` | Start and graceful stop of the server |
| `src/journal.js` | The journal table and its handler |
| `src/security.js` | Headers, rate limit, roles |
| `src/errors.js`, `src/error-catalog.js`, `src/error-page.js` | Errors, their texts and the page |
| `src/openapi.js` | OpenAPI built from the same schemas |
| `limits.json` | All limits |

The files are divided by purpose, so the resource schemas, the validation rules, the journal and the roles can be changed independently of each other.

### 3.2 Endpoints

For every resource six standard operations are implemented, and extra operations for diagrams and projects.

All operations with the method, address, description, request body example and expected answer are given in table 3. The address `/api/users` is given as an example, the same operations are implemented for `projects` and `diagrams`. The application assembly is shown in appendix A, the routes and the error handler in appendix B, the common logic of resources in appendix C and the field validation in appendix D.

Table 3 – Basic operations of the API with examples

| Method | URL | Description | Request body example | Expected answer |
| --- | --- | --- | --- | --- |
| `GET` | `/api/users` | List of users | none | 200, `{"data": [{…}, {…}], "meta": {"page": 1, "limit": 20, "total": 2}}` |
| `GET` | `/api/users/1` | One record | none | 200, the user object |
| `POST` | `/api/users` | Create a user | `{"name": "Anna", "email": "anna@example.com", "role": "owner"}` | 201, a user with `id` and `createdAt` |
| `PUT` | `/api/users/2` | Full replacement | `{"name": "Alan T", "email": "alan@example.com", "role": "editor"}` | 200, the user with new fields |
| `PATCH` | `/api/users/1` | Partial change | `{"role": "editor"}` | 200, the user with `"role":"editor"` |
| `DELETE` | `/api/users/1` | Delete a user | none | 409, the user still owns projects |
| `DELETE` | `/api/diagrams/2` | Delete a diagram | none | 204, no body |
| `GET` | `/api/diagrams` | List with `q=billing` and `sort=-title` | none | 200, a list with the `meta` object |
| `POST` | `/api/diagrams` | Create a diagram | `{"title": "Billing schema", "notation": "ERD", "code": "invoice -> payment", "projectId": 1}` | 201, a diagram with `"status":"draft"` |

The basic operations are implemented in the same way for all three resources by a common router, so the examples show the behaviour of each of them. The number of a record and its creation time are assigned by the server and are not changed by a client.

The additional operations and a validation example are given in table 4.

Table 4 – Additional operations of the API with examples

| Method | URL | Description | Request body example | Expected answer |
| --- | --- | --- | --- | --- |
| `GET` | `/api/users/1/projects` | Projects of one user | none | 200, a list of projects with `meta` |
| `GET` | `/api/projects/1/diagrams` | Diagrams of one project | none | 200, a list of diagrams with `meta` |
| `POST` | `/api/diagrams/1/publish` | Publish, a repeat changes nothing | none | 200, a diagram with `"status":"published"` |
| `POST` | `/api/diagrams/1/duplicate` | A copy of a diagram as a draft | none | 201, a copy with `"status":"draft"` |
| `POST` | `/api/users` | Invalid data | `{"name": "", "email": "x"}` | 400, `validation_failed` and the list of fields |

The field `createdAt` is unique for every record: the clock is strictly increasing, so two records never match even within one millisecond. Lists accept the parameters `page` and `limit` for pages, `sort` for sorting (a minus sign means descending), `q` for search over text fields and a field name for an exact filter. A list answer holds the array `data` and the object `meta` with the total number of records. The route `GET /api/users/:id/projects` answers 404 for an unknown user. Detailed examples are collected in the file `API.md`.

### 3.3 Input validation and errors

The schema of every resource sets the type, whether the field is required, the maximum length, the list of allowed values and the default value. The validation is implemented so that all problems found are returned at once, unknown fields and whitespace-only values are rejected, and the references `ownerId` and `projectId` are matched with existing records. For `PATCH` only the fields present in the request are validated. All limits are kept in the file `limits.json`. All errors, including invalid JSON, an unknown address and an unexpected failure, are returned in one format with the fields `code`, `message`, `title`, `description` and `requestId`.

The validation is carried out before the data are changed: with a wrong field the record is neither created nor changed, and the field `details` lists all problems found. Spaces at the ends of strings are removed, control and invisible characters are rejected, and an email address is brought to one form before the check for uniqueness. The number of records in every collection is limited, and exceeding the limit leads to the error 409.

The error codes are collected in table 5.

Table 5 – API error codes

| Code | When it is returned |
| --- | --- |
| 400 | Invalid body, JSON or field value, invalid headers `X-User-Id` and `X-Role` |
| 403 | An ordinary user changes someone else's record or deletes a project |
| 404 | The record or the address does not exist |
| 405, 406, 415 | The method is not supported, the needed answer type or body type is not supported |
| 409 | A user with projects or a project with diagrams is deleted, the parent of a new record is already deleted |
| 412 | The `If-Match` condition did not match on change or delete |
| 413 | The request body is larger than the limit from `limits.json` |
| 429 | More requests than allowed arrive within a minute |
| 500 | A server failure, including an unavailable request journal |

Deleting a user with projects or a project with diagrams is rejected with code 409 instead of silently deleting the linked records. If a parent is deleted at the moment a child record is added to it, the outcome is always one of three: 201, 404 or 409. A 5xx answer and a dangling record without a parent never happen. One test checks the creation of a project while its owner is deleted, in both orders, and another one checks twenty parallel requests of every kind: there is no 5xx answer and the ids stay unique. A conditional request with the `If-Match` header protects against a lost update: if the record has already been changed, the answer is 412.

### 3.4 Roles and the answer 403

Sign-in is not implemented in the work, the identity is set by headers. The header `X-User-Id` holds the number of a user, and `X-Role` is `user` by default or `admin`. A request without `X-User-Id` is anonymous and not restricted, as before the roles.

The answer 403 differs from 404 in that the record exists and the action is forbidden. So the record is found first, then the rights are checked and only after that the request body is read, and a user without rights learns nothing about the validation rules of the body. An administrator passes the same checks, but the limits by the owner of a record do not apply.

The rules for a request with `X-User-Id` are collected in table 6.

Table 6 – Rights of the roles

| Action | Ordinary user | Administrator |
| --- | --- | --- |
| Change or delete one's own user record | yes | yes |
| Change or delete the record of another user | 403 | yes |
| Change one's own project, create a project for oneself | yes | yes |
| Change someone else's project, give a project to another user | 403 | yes |
| Delete a project | 403 | yes |
| Change, delete, publish, copy a diagram and create one | only in one's own project, otherwise 403 | yes |

A wrong header value gives 400, and the number of a non-existent user in `X-User-Id` gives 403. First it is checked that the record exists (404), then the rights (403), then the request body. The headers are trusted: this is a teaching simplification, in a real system the identity is taken from a verified session or token. The listing is given in appendix E.

### 3.5 Request journal and the order of actions

The journal is kept in the table `request_log` of an SQLite database with the columns time, method, path, client address, status code and request number `request_id`. The order for every request is as follows. First a number is assigned to the request and returned in the header `X-Request-Id`. Then, before the action, a row with the time, method, path, client address and request number is inserted into the table. After a failed insert the action is not carried out and the answer 500 with the code `journal_unavailable` is returned: work without a journal is forbidden. After a successful insert the action is carried out and the final status code is added to the row. Failed attempts with codes 400, 403, 404, 409 and 412 stay in the journal too.

Two groups of requests do not reach the journal: the health check `GET /health` and the requests rejected by the rate limit with code 429. The health check goes before the journal so that monitoring does not fill the table or use up the limit. Excess requests are rejected before the journal so that their flow does not fill the table. The journal write and the action on the data are not in one transaction, because the data of the resources is kept in an array, so the atomicity "no record, no action" is provided by the order of the steps: a journal failure cancels the action. A failure after the action, while the final code is written, does not change the answer to the client, the error is written to the server console. The listing is given in appendix F.

The table `request_log` allows restoring by the request number which action is carried out and how it ends: until a row receives a status code the action is not finished, and after a failed write there is no row at all. Because of this the journal does not drift from the actions really carried out. The rows are created only for the requests that reach the journal, so the requests rejected by the rate limit and the health checks are not counted in the table.

A journal failure is reproduced while the server runs, not by a button. The server is started with `$env:JOURNAL_FILE='demo.sqlite'; npm start`, then in another window the journal table is dropped by the command `node tools/break-journal.mjs demo.sqlite`, after which every request received the answer 500. The table is restored by `node tools/break-journal.mjs demo.sqlite --restore`. The environment variable is removed by `Remove-Item Env:JOURNAL_FILE`.

The journal table with real rows is shown in figure 1.

![The request_log table](figures/journal-table.png)

Figure 1 – The request_log table in a PowerShell window

The rows of the table show the method, the path and the final code of every request: successful requests are recorded with the codes 200 and 201, rejected ones with the codes 400, 403, 404 and 409, and the health check does not reach the table.

### 3.6 Error pages

For a browser an arranged page is returned instead of JSON, with the code, a title, three blocks "What happened", "Likely cause" and "What to do", and the request number. The same number is given in the header `X-Request-Id`, in the error body, in the journal table and in the server console line, so the request is easy to find by it. The error texts are written in English, like the other API texts.

The error pages are formed by one handler from the catalog of texts `src/error-catalog.js`. The form of the answer is chosen by the header `Accept`: if a browser asks for HTML, an arranged page is returned, otherwise JSON. For addresses outside `/api` the separate code `route_not_found` with its own text is used. Every page holds the code, a title, a short message, three explanation blocks and the request number, so a user and an administrator get the same data about the error.

The 404 page for an unknown address is shown in figure 2.

![The 404 page](figures/error-404.png)

Figure 2 – The 404 error page with the request number

The page is styled like the site and holds no service data about the server.

The texts for all codes are gathered in one catalog, so the wording of the errors is changed in one place without changes to the routes. The page holds no scripts and no external resources, which agrees with the content security policy.

The 429 page is returned when the limit of requests per minute set in `limits.json` is exceeded. For the shot the limit is lowered to three requests by the variable `RATE_LIMIT_MAX`. The page is shown in figure 3.

![The 429 page](figures/error-429.png)

Figure 3 – The 429 error page after the request limit

The answer states the waiting time in seconds, and there is no row in the journal for this request.

The 500 page for an unavailable journal is shown in figure 4. It comes from a real failure: the journal table is dropped under the running server, and the action is not carried out.

![The 500 page](figures/error-500.png)

Figure 4 – The 500 error page for a journal failure

The request number on the page matches the number in the server console, and the data are not changed.

The 403 page is returned when an ordinary user tries to delete a project. The `X-User-Id` header and `DELETE` cannot be sent from the address bar of a browser, so the shot is taken in Postman and shown in figure 5.

![The answer 403](figures/postman-403.png)

Figure 5 – The answer 403 to DELETE /api/projects/1

The attempt is rejected and the data are not changed, and the answer holds the request number, by which the row with the code 403 is found in the journal.

### 3.7 API documentation

The route `GET /api/openapi.json` returns the API description in the OpenAPI 3.0 format. It is built from the same schemas that validate requests, so field lengths, lists of allowed values and required fields in the document match the code. The document is suitable for opening in Swagger UI and for import into Postman. The reference of operations is generated from the same document by the script `tools/gen-api-md.mjs` into the files `API.generated.ru.md` and `API.generated.en.md`. A test compares them with the server answer, so they do not drift from the code. The possible error codes are listed in the reference for every operation.

The field `requestId` is described in the error schema, so a client knows beforehand by which value a request is searched for in the journal. The role headers are listed only for the operations that can answer with the code 403.

The description is opened in a browser window at `http://localhost:4230/api/openapi.json`, and a fragment is shown in figure 6. In it the change and delete operations have the headers `X-User-Id` and `X-Role` and the answer 403.

![API description](figures/api-docs.png)

Figure 6 – The OpenAPI description at /api/openapi.json

The document is the source of the references `API.generated.ru.md` and `API.generated.en.md`, so the description and the code cannot drift apart.

### 3.8 Checking requests in Postman

The requests of every method are sent in Postman, and the same set of requests is collected in the collection `postman_collection.json` for import and in the file `requests.http`. For every method a shot of the request and answer area is given: the request, the status code and the response body.

The requests are carried out in the order of reading, creation, full replacement, partial change and deletion, so every next figure shows the state of the data after the previous requests. The status codes match tables 3 and 4: 200 for reading and changing, 201 for creation, 204 for deletion without a body, 409 for a conflict and 400 for invalid data. The request bodies are passed in the JSON format with the header `Content-Type: application/json`, and the answers come in the same format together with the header `X-Request-Id`.

Reading the list with `GET /api/users` is shown in figure 7.

![GET /api/users](figures/postman-get.png)

Figure 7 – GET /api/users, the answer 200 in Postman

The body of the answer holds the array `data` with two users and the object `meta` with the total number of records.

Creating a diagram with `POST /api/diagrams` and a JSON body is shown in figure 8.

![POST /api/diagrams](figures/postman-post.png)

Figure 8 – POST /api/diagrams, the answer 201 in Postman

The new diagram received the number 4 and the status `draft`, and the creation time is set by the server.

A full replacement with `PUT /api/users/2` is shown in figure 9.

![PUT /api/users/2](figures/postman-put.png)

Figure 9 – PUT /api/users/2, the answer 200 in Postman

All fields of the user are replaced by the sent values, the number and the creation time are not changed.

A partial change with `PATCH /api/users/1` is shown in figure 10.

![PATCH /api/users/1](figures/postman-patch.png)

Figure 10 – PATCH /api/users/1, the answer 200 in Postman

Only the field `role` is changed, the other fields of the user are kept.

Deleting a diagram with `DELETE /api/diagrams/2` passes without a response body, as in figure 11.

![DELETE /api/diagrams/2](figures/postman-delete.png)

Figure 11 – DELETE /api/diagrams/2, answer 204 in Postman

The body of the answer is empty, and a repeated request to the same address returns 404.

Deleting a user who still owns projects is rejected with code 409, as in figure 12.

![DELETE /api/users/1](figures/postman-delete-409.png)

Figure 12 – DELETE /api/users/1, answer 409 in Postman

The user is not deleted, because projects are still owned by this user.

The request `POST /api/users` with an empty name and a wrong email is rejected, as in figure 13.

![POST /api/users with invalid data](figures/postman-validation.png)

Figure 13 – POST /api/users with errors, answer 400

The other requests to the same API are checked from a browser and are described in the next subsection.

### 3.9 Checking requests from a browser

Only `GET` requests are sent from the address bar of a browser, the other methods are shown above in Postman. The server is started with `npm start` and the variable `PORT` set to 4230, and the requests are opened in a Chrome window with the address bar.

The answer to `GET /api/users` at `http://localhost:4230/api/users` is shown in figure 14.

![List of users](figures/02-users-list.png)

Figure 14 – The answer to GET /api/users in a browser

The answer holds an array of users and the object `meta`.

One record at `http://localhost:4230/api/users/1` is shown in figure 15.

![One user](figures/03-user-one.png)

Figure 15 – The answer to GET /api/users/1 in a browser

The answer holds one user object with the fields `id`, `name`, `email` and `role`.

Search, sorting and pages work through the address parameters `?q=billing&sort=-title&page=1&limit=10`, and the result is shown in figure 16.

![Search and sorting](figures/06-diagrams-search.png)

Figure 16 – GET /api/diagrams with search and sorting

Only the records that contain the word of the query are left in the list, and the order is set by the parameter `sort`.

The extra route `GET /api/users/1/projects` returns the projects of one user, as in figure 17.

![Projects of a user](figures/07-user-projects.png)

Figure 17 – The answer to GET /api/users/1/projects

The answer holds the projects of one user and the object `meta`.

These requests confirm that the list parameters are handled in the same way for a main list and for a nested route, and an unknown or repeated parameter leads to the error 400. The page number and the page size are checked as strictly as the fields of a request body.

A request for a non-existent record at `http://localhost:4230/api/users/999` gives the error shown in figure 18.

![The answer 404](figures/04-user-404.png)

Figure 18 – The 404 page for GET /api/users/999

The record number 999 does not exist, so the code 404 is returned.

A wrong number in the address `http://localhost:4230/api/users/abc` is rejected, as in figure 19.

![The answer 400](figures/05-user-400.png)

Figure 19 – The 400 page for GET /api/users/abc

The error pages in a browser match the JSON answers of the API by the codes and the request numbers.

Automatic tests are written that start the server on a free port and check every method, the status codes, filters, sorting, pages, validation errors, links between resources, extra operations, roles with the answer 403, the order "journal record before the action", a journal failure with the answer 500, the exclusion of `/health` and of the answer 429 from the journal, races when a parent is deleted, and the error pages. There are 176 server tests, and the coverage of lines, branches and functions is 100 percent. The command is `npm test` in the project folder.

The console message at server start is shown in figure 20.

![Server console](figures/console.png)

Figure 20 – A PowerShell window after npm start

After the start the server reports the address at which the API is available.

The result of `npm test` with the number of tests and the code coverage is shown in figure 21.

![Test result](figures/tests.png)

Figure 21 – The end of npm test with 100 percent coverage

The coverage is 100 percent of lines, branches and functions, and there are no uncovered lines in the table.

## 4 Answers to the Control Questions

The number in the group list is 26, so the answers are given to questions 25, 26 and 27.

25. What are "cross-resource links" and how are they implemented in a REST API (for example, getting the orders of a user)?

    These are links between records of different resources, for example a project belongs to a user and a diagram belongs to a project. A link is expressed in an API in three ways. By way 1 the link is a reference field in the record, in this work `ownerId` of a project and `projectId` of a diagram, and the existence of such a record is checked by the server, otherwise 409 is returned. By way 2 a nested route is used for reading, for example `GET /api/users/:id/projects` returns the projects of a user and `GET /api/projects/:id/diagrams` the diagrams of a project. By way 3 a list filter is used, and `GET /api/projects?ownerId=1` gives the same. A link protects deletion as well: a user with projects and a project with diagrams are not deleted, the answer is 409.

26. Which status codes are used for redirects (3xx)? Are they needed in a REST API?

    Code 301 means a permanent move of an address, 302 a temporary one, codes 307 and 308 do the same but keep the request method, code 303 sends the client to another address with the `GET` method, and code 304 says that the cached answer is still valid. In Express a redirect is performed by the call `res.redirect(status, url)`. In a REST API redirects are rarely needed: after `POST` the server returns 201 with the `Location` header and the record itself instead of redirecting the client. They are used when an address or an API version moves, and code 304 is used for conditional requests with `ETag`. Redirects are not used in this work, and `ETag` is returned in the answers.

27. How do you state the possible error codes and their descriptions in the API documentation?

    In OpenAPI the codes are listed for every operation in the `responses` section, for example `400`, `403`, `404` and `409`, and each gets a description and a body schema. The common error schema is described once in `components` and linked by reference. In this work the documentation is available at `GET /api/openapi.json` and in the file `API.md`: every route has a column with the possible error codes, and the section "Errors" shows the single answer shape `{ "error": { "code", "message", "title", "description", "requestId", "details" } }` and lists the `code` values. The expected errors are thus known to the client.

## Conclusion

A REST API with three linked resources is designed and implemented for the DSLKit project. CRUD operations, filtering, search, sorting, pages, publishing and copying of diagrams, validation of the input data and of the links between records, and errors of one format with a request number are implemented. Roles distinguish an ordinary user and an administrator and give a real answer 403. The request journal is kept in a database table by the rules of the even variant and is written before the action, and its failure gives the answer 500 without carrying out the action. The API description is collected in `API.md` and in `GET /api/openapi.json`, the automatic tests cover all the code, and the requests of every method are checked in Postman.

The limits of the work are named directly. The data of the resources is kept in in-memory arrays and is lost when the server restarts, as the task requires, and only the request journal is kept in a database. The identity of a user is set by the headers `X-User-Id` and `X-Role` and is trusted, so in a real system it must be taken from a verified session or token. The error texts are written in English. The journal write and the action on the data are not in one transaction, and this is solved by the order of the steps: first the journal row, then the action, and if the journal fails the action is not carried out. These limits are described in the text of the work and in the file `README.md` of the project.

## Appendix A (mandatory) Assembly of app.js

The comments in the listings of all appendices are written in English, as in the source files of the project.

{{code:part-2/pz-02-rest-api/src/app.js#65-124}}

## Appendix B (mandatory) Routes of app.js

{{code:part-2/pz-02-rest-api/src/app.js#125-268}}

## Appendix C (mandatory) resource.js

{{code:part-2/pz-02-rest-api/src/resource.js#17-165}}

## Appendix D (mandatory) validation.js

{{code:part-2/pz-02-rest-api/src/validation.js}}

## Appendix E (mandatory) security.js

{{code:part-2/pz-02-rest-api/src/security.js}}

## Appendix F (mandatory) journal.js

{{code:part-2/pz-02-rest-api/src/journal.js#9-51}}
