const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getPlayer, search, playTrack, isMusicAvailable } = require('../../services/music');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('applemusic')
        .setDescription('Recherche et joue un morceau ou une playlist Apple Music')
        .addStringOption(option =>
            option.setName('query')
                .setDescription('Titre du morceau ou lien Apple Music (album, playlist, titre)')
                .setRequired(true)),
    async execute(interaction) {
        const query = interaction.options.getString('query');

        if (!isMusicAvailable()) {
            return interaction.reply({
                content: '❌ Le système musical est temporairement indisponible.',
                flags: MessageFlags.Ephemeral
            });
        }

        const voiceChannel = interaction.member.voice.channel;
        if (!voiceChannel) {
            return interaction.reply({
                content: '❌ Tu dois être dans un salon vocal !',
                flags: MessageFlags.Ephemeral
            });
        }

        await interaction.deferReply();

        try {
            const result = await search(query, interaction.user, 'applemusic');
            const { loadType, tracks, playlistInfo } = result;

            if (!tracks || tracks.length === 0) {
                return interaction.editReply('❌ Aucun résultat trouvé sur Apple Music.');
            }

            const player = await getPlayer(interaction.guild.id, voiceChannel.id, interaction.guild.shardId);
            player.textChannel = interaction.channel;

            if (loadType === 'playlist') {
                for (const track of tracks) {
                    player.addTrack(track);
                }

                if (!player.current) {
                    const firstTrack = player.nextTrack();
                    if (firstTrack) {
                        await playTrack(player, firstTrack);
                    }
                }

                return interaction.editReply(`🍎 **Playlist Apple Music ajoutée :** ${playlistInfo?.name || 'Inconnue'} (${tracks.length} morceaux)`);
            } else {
                const track = tracks[0];

                if (!player.current) {
                    await playTrack(player, track);
                    return interaction.editReply(`🍎 **Lecture Apple Music :** ${track.info.title}`);
                } else {
                    player.addTrack(track);
                    return interaction.editReply(`✅ Ajouté à la file (position ${player.queue.length}) : **${track.info.title}** 🍎`);
                }
            }
        } catch (error) {
            console.error('[AppleMusic Command Error]', error);
            const userMsg = error.message && error.message.length < 150 ? error.message : 'Une erreur est survenue lors de la lecture.';
            return interaction.editReply(`❌ ${userMsg}`);
        }
    },
};
