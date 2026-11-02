import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../core/prisma/prisma.service';
import { MetaMensualDto } from './dto/meta.dto';

const TIPO_META = 'meta_mensual';

@Injectable()
export class MetaService {
    private readonly logger = new Logger(MetaService.name);

    constructor(private readonly prisma: PrismaService) { }

    async get(anio: number, mes: number) {
        const inicio = new Date(Date.UTC(anio, mes - 1, 1));
        const fin = new Date(Date.UTC(anio, mes, 0));

        const row = await this.prisma.meta.findFirst({
            where: {
                tipo: TIPO_META,
                activo: true,
                fecha_inicio: inicio,
                fecha_fin: fin,
            },
        });

        return { anio, mes, valor: row ? Number(row.valor_meta) : 100 };
    }

    async upsert(dto: MetaMensualDto, idUsuario: number) {
        const inicio = new Date(Date.UTC(dto.anio, dto.mes - 1, 1));
        const fin = new Date(Date.UTC(dto.anio, dto.mes, 0));

        const existente = await this.prisma.meta.findFirst({
            where: { tipo: TIPO_META, fecha_inicio: inicio, fecha_fin: fin },
        });

        let row: any;
        let accion: string;

        if (existente) {
            row = await this.prisma.meta.update({
                where: { id: existente.id },
                data: {
                    valor_meta: dto.valor,
                    valor_actual: dto.valor,
                    activo: true,
                    actualizado_en: new Date(),
                },
            });
            accion = 'update';
        } else {
            row = await this.prisma.meta.create({
                data: {
                    tipo: TIPO_META,
                    valor_meta: dto.valor,
                    valor_actual: dto.valor,
                    fecha_inicio: inicio,
                    fecha_fin: fin,
                    activo: true,
                },
            });
            accion = 'create';
        }

        try {
            await this.prisma.meta_historial.create({
                data: {
                    id_meta: row.id,
                    id_empleado: BigInt(idUsuario),
                    tipo: TIPO_META,
                    valor_meta: dto.valor,
                    fecha_inicio: inicio,
                    fecha_fin: fin,
                    accion,
                },
            });
        } catch (e) {
            this.logger.error('No se pudo guardar el historial', e);
        }

        return { anio: dto.anio, mes: dto.mes, valor: Number(row.valor_meta) };
    }
}