# Reverse engineering: OpenAPI to UML class and sequence diagrams

`openapiToClass(input, lang, title)` and `openapiToSequence(input, path, method, lang, title)` from `site/js/utils/reverse-openapi-uml.js` extend the ERD import (see [REVERSE-ERD.en.md](REVERSE-ERD.en.md)). The input is JSON, YAML or an object already read; the result is `{ ok, code, warnings }` or `{ ok: false, reason, warnings }`. The code opens in the editor as `diagram uml class` or `diagram uml sequence`.

## Class diagram from components.schemas

- Every schema is a class; a schema with `enum` is a class `<<enum>>` with the values.
- Fields: `+ name: type`. The type is the `format` (`int64`), else the `type`, `Name` for a `$ref`, `Name[]` for an array. A field that is not in `required` gets a `?`.
- A property with `$ref` is the association `A "1" --> "0..1" B : field`; an array of `$ref` is `A "1" --> "0..*" B : field`. A reference to a schema that is not in the document stays only in the field type.
- `allOf`: a `$ref` member is the inheritance `Child --|> Parent`; inline members add their properties (and `required`) to the class.
- `definitions` (Swagger 2) is read like `components.schemas`.

## Sequence diagram of one path

`openapiToSequence(doc, '/pets/{id}', 'get')` gives the participants `Client` and `Server`, the call `GET /pets/{id} (id, Body)` (path and query parameter names, the type of the request body) and the answers by status: one answer is a plain reply, several are an `alt` with a branch per status (`200 Pet OK`: status, body type, description). Without the method (`''`) every operation of the path follows in the order get, put, post, delete, options, head, patch, trace.

Failures: `too-large`, `syntax`, `empty` (no schemas), `no-path`, `no-operation`. Limits and safety are as in the ERD import: 1 MiB, 200 schemas, 200 fields, no regular expressions with repeated groups, no network.
