package server.stats;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.regex.Pattern;
import server.accounts.Account;

/**
 * {@code GET /api/stats/discord}'s answer to a signed-in request (Phase 28): every numbered player
 * whose account is a Discord account, by number, as {@code {"players": [{"number", "id",
 * "username", "avatarUrl"}…]}}, so a player's page can show who they are on Discord. A signed-out
 * request gets {@link #SIGNED_OUT}, and {@code /api/stats/games} never holds any of it. Built on
 * every request: a few dozen rows from the two stores, with nothing kept.
 */
public final class DiscordPlayers {
    /** The answer to a signed-out request: no players. */
    public static final String SIGNED_OUT = "{\"players\":[]}";

    private static final ObjectMapper JSON = new ObjectMapper();
    /** A Discord user ID (a snowflake): digits only. A test account's {@code test-…} is none. */
    private static final Pattern DISCORD_ID = Pattern.compile("[0-9]+");
    /** An avatar hash as Discord gives it: hex, with {@code a_} for an animated one. */
    private static final Pattern AVATAR_HASH = Pattern.compile("[A-Za-z0-9_]+");

    private final GameStore store;
    private final Function<String, Account> account;

    /**
     * @param store   the records, whose players' numbers the answer uses.
     * @param account an account by its ID, or null for none.
     */
    public DiscordPlayers(GameStore store, Function<String, Account> account) {
        this.store = store;
        this.account = account;
    }

    /**
     * The signed-in answer.
     *
     * @throws RuntimeException if a database read fails.
     */
    public String body() {
        List<Map<String, Object>> players = new ArrayList<>();
        for (GameStore.PlayerRow row : store.players()) {
            Account found = account.apply(row.accountId());
            if (found == null || !DISCORD_ID.matcher(found.id()).matches() || found.discordUsername() == null) {
                continue;
            }
            Map<String, Object> player = new LinkedHashMap<>();
            player.put("number", row.number());
            player.put("id", found.id());
            player.put("username", found.discordUsername());
            player.put("avatarUrl", avatarUrl(found.id(), found.discordAvatar()));
            players.add(player);
        }
        try {
            return JSON.writeValueAsString(Map.of("players", players));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Could not write the Discord players.", e);
        }
    }

    /**
     * The URL of a Discord user's picture: their avatar as a 64px PNG (an animated one's first
     * frame), or with no avatar, or a stored value that is no avatar hash, Discord's default
     * picture for their ID.
     */
    static String avatarUrl(String id, String hash) {
        if (hash != null && AVATAR_HASH.matcher(hash).matches() && DISCORD_ID.matcher(id).matches()) {
            return "https://cdn.discordapp.com/avatars/" + id + "/" + hash + ".png?size=64";
        }
        return "https://cdn.discordapp.com/embed/avatars/" + defaultPicture(id) + ".png";
    }

    /** Discord's default picture for a user: {@code (id >> 22) % 6}, or 0 for an ID that is no number. */
    private static long defaultPicture(String id) {
        try {
            return (Long.parseUnsignedLong(id) >>> 22) % 6;
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
