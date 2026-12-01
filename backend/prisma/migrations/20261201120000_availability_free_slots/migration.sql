-- AvailabilityBlock (franjas OCUPADAS) se sustituye por AvailabilityFreeSlot (franjas LIBRES).
-- Los datos se invierten para que el horario efectivo de cada persona quede igual:
-- libre = [00:00, 24:00) menos lo que antes estaba marcado como ocupado.
-- Las etiquetas antiguas ("Clases"...) describían tiempo ocupado y no se conservan.

-- CreateTable
CREATE TABLE "AvailabilityFreeSlot" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "day_of_week" "DayOfWeek" NOT NULL,
    "start_minute" INTEGER NOT NULL,
    "end_minute" INTEGER NOT NULL,
    "label" TEXT,

    CONSTRAINT "AvailabilityFreeSlot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AvailabilityFreeSlot_user_id_day_of_week_idx" ON "AvailabilityFreeSlot"("user_id", "day_of_week");

-- AddForeignKey
ALTER TABLE "AvailabilityFreeSlot" ADD CONSTRAINT "AvailabilityFreeSlot_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: invertir las franjas ocupadas antiguas
INSERT INTO "AvailabilityFreeSlot" ("id", "user_id", "day_of_week", "start_minute", "end_minute", "label")
WITH busy AS (
    SELECT
        user_id,
        day_of_week,
        start_minute,
        end_minute,
        -- Fin más tardío de las franjas anteriores del mismo día (tolera solapes antiguos)
        MAX(end_minute) OVER (
            PARTITION BY user_id, day_of_week
            ORDER BY start_minute, end_minute
            ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
        ) AS prev_end
    FROM "AvailabilityBlock"
),
gaps AS (
    -- Hueco antes de cada franja ocupada
    SELECT user_id, day_of_week, COALESCE(prev_end, 0) AS start_minute, start_minute AS end_minute
    FROM busy
    WHERE start_minute > COALESCE(prev_end, 0)
    UNION ALL
    -- Hueco desde la última franja ocupada hasta medianoche
    SELECT user_id, day_of_week, MAX(end_minute), 1440
    FROM busy
    GROUP BY user_id, day_of_week
    HAVING MAX(end_minute) < 1440
    UNION ALL
    -- Días sin ninguna franja ocupada: todo el día libre
    SELECT u.id, d.day, 0, 1440
    FROM "User" u
    CROSS JOIN unnest(enum_range(NULL::"DayOfWeek")) AS d(day)
    WHERE NOT EXISTS (
        SELECT 1 FROM "AvailabilityBlock" b WHERE b.user_id = u.id AND b.day_of_week = d.day
    )
)
SELECT gen_random_uuid(), user_id, day_of_week, start_minute, end_minute, NULL
FROM gaps;

-- DropTable
DROP TABLE "AvailabilityBlock";
