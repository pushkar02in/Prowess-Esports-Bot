require("dotenv").config();
const { Client, GatewayIntentBits, EmbedBuilder } = require("discord.js");
const mongoose = require("mongoose");
const cron = require("node-cron");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers
  ]
});

// ================= DATABASE =================
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log("✅ MongoDB Connected"))
  .catch(err => console.log(err));

// ================= SCHEMA =================
const announceSchema = new mongoose.Schema({
  guildId: String,
  channelId: String,
  title: String,
  description: String,
  color: String,
  roleId: String,
  time: String,
  days: [String],
  active: Boolean
});

const Announcement = mongoose.model("Announcement", announceSchema);

const activeJobs = new Map();
const PREFIX = "!";

client.once("ready", async () => {
  console.log(`🚀 Logged in as ${client.user.tag}`);

  const saved = await Announcement.find({ active: true });

  saved.forEach(data => {
    if (!data.days || !data.time) return;

    const [hour, minute] = data.time.split(":");
    const cronExpression = `${minute} ${hour} * * ${data.days.join(",")}`;

    const job = cron.schedule(cronExpression, async () => {
      const guild = client.guilds.cache.get(data.guildId);
      if (!guild) return;

      const channel = guild.channels.cache.get(data.channelId);
      if (!channel) return;

      const embed = new EmbedBuilder()
        .setTitle(data.title || "Announcement")
        .setDescription(
          (data.description || "")
            .replace("{server}", guild.name)
            .replace("{membercount}", guild.memberCount)
        )
        .setColor(data.color || "#00ff00")
        .setTimestamp();

      const rolePing = data.roleId ? `<@&${data.roleId}>` : "";

      channel.send({
        content: rolePing,
        embeds: [embed]
      });

    });

    activeJobs.set(data.guildId, job);
  });
});

client.on("messageCreate", async message => {
  if (message.author.bot) return;
  if (!message.content.startsWith(PREFIX)) return;

  const args = message.content.slice(PREFIX.length).trim().split(/ +/);
  const command = args.shift().toLowerCase();

  if (command === "setannouncechannel") {
    const channel = message.mentions.channels.first();
    if (!channel) return message.reply("Mention channel.");

    await Announcement.findOneAndUpdate(
      { guildId: message.guild.id },
      { channelId: channel.id },
      { upsert: true }
    );

    message.reply("✅ Channel set.");
  }

  if (command === "setannouncetime") {
    const time = args[0];
    if (!time || !time.includes(":"))
      return message.reply("Use HH:MM (24h)");

    await Announcement.findOneAndUpdate(
      { guildId: message.guild.id },
      { time },
      { upsert: true }
    );

    message.reply("✅ Time set.");
  }

  if (command === "setannouncedays") {
    const validDays = {
      sun: 0, mon: 1, tue: 2, wed: 3,
      thu: 4, fri: 5, sat: 6
    };

    const input = args[0];
    if (!input) return message.reply("Use mon,wed,fri");

    const selected = input.split(",").map(d => d.toLowerCase());
    const cronDays = selected.map(d => validDays[d]).filter(d => d !== undefined);

    if (cronDays.length === 0)
      return message.reply("Invalid days.");

    await Announcement.findOneAndUpdate(
      { guildId: message.guild.id },
      { days: cronDays },
      { upsert: true }
    );

    message.reply("✅ Days set.");
  }

  if (command === "setannouncetitle") {
    const title = args.join(" ");
    await Announcement.findOneAndUpdate(
      { guildId: message.guild.id },
      { title },
      { upsert: true }
    );
    message.reply("✅ Title updated.");
  }

  if (command === "setannouncedescription") {
    const description = args.join(" ");
    await Announcement.findOneAndUpdate(
      { guildId: message.guild.id },
      { description },
      { upsert: true }
    );
    message.reply("✅ Description updated.");
  }

  if (command === "setannouncecolor") {
    const color = args[0];
    await Announcement.findOneAndUpdate(
      { guildId: message.guild.id },
      { color },
      { upsert: true }
    );
    message.reply("✅ Color updated.");
  }

  if (command === "setannouncerole") {
    const role = message.mentions.roles.first();
    if (!role) return message.reply("Mention role.");

    await Announcement.findOneAndUpdate(
      { guildId: message.guild.id },
      { roleId: role.id },
      { upsert: true }
    );
    message.reply("✅ Role set.");
  }

  if (command === "startannounce") {

    const data = await Announcement.findOne({ guildId: message.guild.id });
    if (!data || !data.channelId || !data.time || !data.days)
      return message.reply("Setup incomplete.");

    if (activeJobs.has(message.guild.id))
      return message.reply("Already running.");

    const [hour, minute] = data.time.split(":");
    const cronExpression = `${minute} ${hour} * * ${data.days.join(",")}`;

    const job = cron.schedule(cronExpression, async () => {

      const guild = client.guilds.cache.get(data.guildId);
      if (!guild) return;

      const channel = guild.channels.cache.get(data.channelId);
      if (!channel) return;

      const embed = new EmbedBuilder()
        .setTitle(data.title || "Announcement")
        .setDescription(
          (data.description || "")
            .replace("{server}", guild.name)
            .replace("{membercount}", guild.memberCount)
        )
        .setColor(data.color || "#00ff00")
        .setTimestamp();

      const rolePing = data.roleId ? `<@&${data.roleId}>` : "";

      channel.send({
        content: rolePing,
        embeds: [embed]
      });

    });

    activeJobs.set(message.guild.id, job);

    await Announcement.updateOne(
      { guildId: message.guild.id },
      { active: true }
    );

    message.reply("🚀 Weekly announcement started.");
  }

  if (command === "stopannounce") {

    if (!activeJobs.has(message.guild.id))
      return message.reply("No active announcement.");

    activeJobs.get(message.guild.id).stop();
    activeJobs.delete(message.guild.id);

    await Announcement.updateOne(
      { guildId: message.guild.id },
      { active: false }
    );

    message.reply("🛑 Announcement stopped.");
  }

});

client.login(process.env.TOKEN);
