CREATE TABLE "ApartmentNote" (
    "id" UUID NOT NULL,
    "apartment_id" UUID NOT NULL,
    "created_by" UUID NOT NULL,
    "content" VARCHAR(280) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApartmentNote_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ApartmentNote_apartment_id_created_at_idx"
    ON "ApartmentNote"("apartment_id", "created_at");

ALTER TABLE "ApartmentNote"
    ADD CONSTRAINT "ApartmentNote_apartment_id_fkey"
    FOREIGN KEY ("apartment_id") REFERENCES "Apartment"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ApartmentNote"
    ADD CONSTRAINT "ApartmentNote_created_by_fkey"
    FOREIGN KEY ("created_by") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
