// src/recibos/dto/declarar-recibo.dto.ts
import { IsString, IsNotEmpty, IsNumber, Min } from 'class-validator';

export class DeclararReciboDto {
  @IsString()
  @IsNotEmpty({ message: 'El mes de facturación es requerido' })
  mes_facturacion!: string; // Ej: "Octubre", "Julio 2026"

  @IsString()
  @IsNotEmpty({ message: 'El número de recibo es requerido' })
  numero_recibo!: string; // Ej: "E001-006"

  @IsNumber({}, { message: 'El monto debe ser numérico' })
  @Min(0.01, { message: 'El monto debe ser mayor a 0' })
  monto_total!: number;
}
