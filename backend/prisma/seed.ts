import "dotenv/config";
import * as bcrypt from "bcrypt";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  // Setor
  let setor = await prisma.sectors.findFirst({
    where: { name: "Comunicação" },
  });

  if (!setor) {
    setor = await prisma.sectors.create({
      data: {
        name: "Comunicação",
      },
    });

    console.log("Setor criado:", setor.name);
  } else {
    console.log("Setor já existe:", setor.name);
  }

  // Time
  let time = await prisma.teams.findFirst({
    where: {
      name: "Comunicação Institucional",
      sector: setor.id,
    },
  });

  if (!time) {
    time = await prisma.teams.create({
      data: {
        name: "Comunicação Institucional",
        sector: setor.id,
      },
    });

    console.log("Time criado:", time.name);
  } else {
    console.log("Time já existe:", time.name);
  }

  // Usuário
  const cpf = "11122233344";
  const email = "lucas.ferreira@barueri.sp.gov.br";

  let user = await prisma.users.findFirst({
    where: {
      OR: [
        { email },
        { cpf },
      ],
    },
  });

  if (!user) {
    const hashedPassword = await bcrypt.hash("barueri123", 10);

    user = await prisma.users.create({
      data: {
        name: "Lucas Ferreira",
        email,
        cpf,
        password: hashedPassword,
        head_manager: false,
      },
    });

    console.log("Usuário criado:", user.name, user.email);
  } else {
    console.log("Usuário já existe:", user.name, user.email);
  }

  // Vínculo usuário ↔ setor
  const setorVinculo = await prisma.users_sectors.findFirst({
    where: {
      user: user.id,
      sector: setor.id,
    },
  });

  if (!setorVinculo) {
    await prisma.users_sectors.create({
      data: {
        user: user.id,
        sector: setor.id,
        sector_manager: false,
      },
    });
    console.log("Vínculo com setor criado");
  }

  // Vínculo usuário ↔ time com team_manager=true
  const timeVinculo = await prisma.users_teams.findFirst({
    where: {
      user: user.id,
      team: time.id,
    },
  });

  if (!timeVinculo) {
    await prisma.users_teams.create({
      data: {
        user: user.id,
        team: time.id,
        team_manager: true,
        team_approver: false,
      },
    });

    console.log("Vínculo criado: team_manager=true");
  } else {
    console.log("Vínculo já existe");
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
