alter table documents
  add column file_name text,
  add column mime_type text,
  add column size_bytes bigint,
  add column sha256 text;

alter table documents
  add constraint documents_file_metadata_check check (
    (file_name is null and mime_type is null and size_bytes is null and sha256 is null)
    or
    (file_name is not null and mime_type is not null and size_bytes between 1 and 12582912 and sha256 ~ '^[a-f0-9]{64}$')
  );

create index documents_created_idx on documents(created_at desc) where archived_at is null;
