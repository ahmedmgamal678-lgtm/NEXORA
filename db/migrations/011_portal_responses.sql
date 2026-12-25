-- Public-facing response is distinct from the internal staff note.
alter table change_requests add column client_response text;
alter table change_requests add constraint change_requests_client_response_length
  check (client_response is null or length(client_response) <= 5000);
