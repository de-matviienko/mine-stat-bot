import 'dotenv/config';
import { Telegraf } from 'telegraf';
import { status } from 'minecraft-server-util';

const token = process.env.TELEGRAM_BOT_TOKEN!;
const serverIp = process.env.MINECRAFT_SERVER_IP!;
const serverPort = Number(process.env.MINECRAFT_SERVER_PORT || 25565);

const bot = new Telegraf(token);

const subscribedChats = new Set<number>();

let lastServerOnline: boolean | null = null;
let lastPlayers = new Set<string>();

type ServerState = {
    online: boolean;
    players: Set<string>;
};

async function getServerState(): Promise<ServerState> {
    try {
        // @ts-ignore
        const result = await status(serverIp, serverPort);

        const players = new Set(
            result.players.sample?.map((player) => player.name) ?? [],
        );

        return {
            online: true,
            players,
        };
    } catch {
        return {
            online: false,
            players: new Set(),
        };
    }
}

async function sendToSubscribedChats(message: string) {
    for (const chatId of subscribedChats) {
        await bot.telegram.sendMessage(chatId, message);
    }
}

async function checkServerEvents() {
    const currentState = await getServerState();

    if (lastServerOnline !== null && currentState.online !== lastServerOnline) {
        await sendToSubscribedChats(
            currentState.online
                ? '🟢 Minecraft сервер онлайн'
                : '🔴 Minecraft сервер оффлайн',
        );
    }

    if (currentState.online && lastServerOnline) {
        const joinedPlayers = [...currentState.players].filter(
            (player) => !lastPlayers.has(player),
        );

        const leftPlayers = [...lastPlayers].filter(
            (player) => !currentState.players.has(player),
        );

        for (const player of joinedPlayers) {
            await sendToSubscribedChats(`🟢 ${player} зашёл на сервер`);
        }

        for (const player of leftPlayers) {
            await sendToSubscribedChats(`🔴 ${player} вышел с сервера`);
        }
    }

    lastServerOnline = currentState.online;
    lastPlayers = currentState.players;
}

bot.start((ctx) => {
    return ctx.reply(
        'Привет! Доступные команды:\n\n' +
        '/stat — проверить сервер\n' +
        '/eventon — включить уведомления\n' +
        '/eventoff — выключить уведомления',
    );
});

bot.command('stat', async (ctx) => {
    try {
        const result = await status(serverIp, serverPort);

        const players = result.players.sample;

        const playerList = players?.length
            ? players.map((player) => `• ${player.name}`).join('\n')
            : 'Никого нет онлайн или сервер не отдаёт список игроков';

        return ctx.reply(
            `🟢 Сервер онлайн\n\n` +
            `🌍 Версия: ${result.version.name}\n` +
            `👥 Игроки: ${result.players.online}/${result.players.max}\n` +
            `📡 Ping: ${result.roundTripLatency}ms\n\n` +
            `📋 Онлайн:\n${playerList}`,
        );
    } catch {
        return ctx.reply('🔴 Сервер оффлайн или недоступен');
    }
});

bot.command('eventon', async (ctx) => {
    subscribedChats.add(ctx.chat.id);

    return ctx.reply(
        '✅ Уведомления включены.\n\n' +
        'Я буду писать, когда сервер станет онлайн/оффлайн, а также когда игроки заходят или выходят.',
    );
});

bot.command('eventoff', async (ctx) => {
    subscribedChats.delete(ctx.chat.id);

    return ctx.reply('🛑 Уведомления выключены.');
});

setInterval(() => {
    checkServerEvents().catch((error) => {
        console.error('Failed to check server events:', error);
    });
}, 30_000);

bot.launch();

console.log('Bot started');