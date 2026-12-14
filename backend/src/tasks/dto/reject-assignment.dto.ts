import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { IsSingleLineText } from '../../common/validators/single-line-text.validator';

export class RejectAssignmentDto {
  // Obligatorio: el responsable de la tarea necesita saber qué falló. El campo de la app es de
  // varias líneas: los saltos (y tabuladores) pasan a ser un espacio, porque el motivo va en una
  // push de una línea; los caracteres invisibles y de dirección sí se rechazan
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.replace(/[\t\n\r]+/g, ' ').trim() : value,
  )
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  @IsSingleLineText()
  reason: string;
}
