create table document_versions (
 id bigserial primary key,
 document_id int not null references documents(id),
 version_number int not null check(version_number > 0),
 storage_key text not null unique check(storage_key like 'documents/%' and position('..' in storage_key)=0),
 file_name text not null,
 mime_type text not null,
 size_bytes bigint not null check(size_bytes between 1 and 12582912),
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 uploaded_by int not null references users,
 created_at timestamptz not null default now(),
 unique(document_id,version_number)
);
insert into document_versions(document_id,version_number,storage_key,file_name,mime_type,size_bytes,sha256,uploaded_by,created_at)
select id,1,storage_key,file_name,mime_type,size_bytes,sha256,uploaded_by,created_at
from documents
where file_name is not null and mime_type is not null and size_bytes between 1 and 12582912
  and sha256 ~ '^[a-f0-9]{64}$'
  and storage_key like 'documents/%' and position('..' in storage_key)=0
on conflict(document_id,version_number) do nothing;
create index document_versions_history_idx on document_versions(document_id,version_number desc);
create trigger audit after insert or update or delete on document_versions for each row execute function audit();
create trigger keep before delete on document_versions for each row execute function refuse();
