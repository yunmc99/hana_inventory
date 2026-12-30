-- Photos and PDFs can be kept in a folder instead (FILES_DIR). Then the row stays and the bytes are not here.
alter table file alter column bytes drop not null;
