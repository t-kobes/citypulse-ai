// Городские службы, которым ситуационный центр передаёт инцидент.

export type ServiceId = "eco" | "education" | "health" | "utilities" | "emergency";

export type Service = {
  id: ServiceId;
  name: string;
  /** что служба делает по умолчанию, если ИИ не предложил своего */
  defaultAction: string;
  /** с какого индекса AQI службу имеет смысл подключать */
  fromAqi: number;
};

export const SERVICES: Service[] = [
  {
    id: "eco",
    name: "Департамент экологии",
    defaultAction: "Внеплановая проверка выбросов ТЭЦ и предприятий района, рейд по сжиганию мусора и угля.",
    fromAqi: 151,
  },
  {
    id: "education",
    name: "Управление образования",
    defaultAction: "Отменить прогулки и уроки физкультуры на улице в школах и детсадах района.",
    fromAqi: 151,
  },
  {
    id: "health",
    name: "Управление здравоохранения",
    defaultAction: "Предупредить поликлиники района, оповестить пациентов с астмой и болезнями сердца.",
    fromAqi: 151,
  },
  {
    id: "utilities",
    name: "Коммунальные службы",
    defaultAction: "Влажная уборка и полив магистралей, запрет сжигания листвы и мусора.",
    fromAqi: 151,
  },
  {
    id: "emergency",
    name: "ДЧС",
    defaultAction: "Оповестить население района через SMS и громкоговорители: закрыть окна, остаться дома.",
    fromAqi: 301,
  },
];

export const serviceById = (id: string) => SERVICES.find((s) => s.id === id);
