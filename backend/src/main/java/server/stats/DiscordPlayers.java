package server.stats;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.javalin.http.Context;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import server.accounts.Account;
import server.accounts.AuthRoutes;

/**
 * {@code GET /api/stats/discord} (Phase 28): for a signed-in request, every numbered player whose
 * account is a Discord account, by number, as {@code {"players": [{"number", "id", "username",
 * "avatarUrl", "defaultAvatarUrl"}…]}}, so a player's page can show who they are on Discord; for a
 * signed-out one, {@link #SIGNED_OUT}. {@code /api/stats/games} never holds any of it. Built on
 * every request, a few dozen rows from the two stores, and kept nowhere: every answer has
 * {@code Cache-Control: no-store}.
 */
public final class DiscordPlayers {
    /** The answer to a signed-out request: no players. */
    public static final String SIGNED_OUT = "{\"players\":[]}";

    private static final Logger logger = LoggerFactory.getLogger(DiscordPlayers.class);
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
     * Answers the request: the players for a signed-in one ({@code AuthRoutes.signedIn}, which
     * renews the session and sets its cookie again), {@link #SIGNED_OUT} for a signed-out one, and
     * {@link #unavailable} while a database read fails (logged).
     */
    public void answer(Context ctx) {
        String body;
        try {
            body = AuthRoutes.signedIn(ctx) == null ? SIGNED_OUT : body();
        } catch (RuntimeException e) {
            logger.error("Could not build the Discord players.", e);
            unavailable(ctx);
            return;
        }
        ctx.header("Cache-Control", "no-store");
        ctx.contentType("application/json");
        ctx.result(body);
    }

    /** The answer while the stats cannot be read: 503 with {@code StatsRoutes.UNAVAILABLE}, never stored. */
    public static void unavailable(Context ctx) {
        ctx.header("Cache-Control", "no-store");
        ctx.status(503);
        ctx.result(StatsRoutes.UNAVAILABLE);
    }

    /**
     * The signed-in answer: every player whose account has a Discord ID and username.
     *
     * @throws RuntimeException if a database read fails.
     */
    String body() {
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
            player.put("defaultAvatarUrl", defaultAvatarUrl(found.id()));
            players.add(player);
        }
        try {
            return JSON.writeValueAsString(Map.of("players", players));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Could not write the Discord players.", e);
        }
    }

    /**
     * A Discord user's picture: their avatar as a 64px PNG (an animated one's first frame), or with
     * no avatar, or a stored value that is no avatar hash, {@link #defaultAvatarUrl}.
     *
     * @param id a Discord user ID.
     */
    static String avatarUrl(String id, String hash) {
        if (hash != null && AVATAR_HASH.matcher(hash).matches()) {
            return "https://cdn.discordapp.com/avatars/" + id + "/" + hash + ".png?size=64";
        }
        return defaultAvatarUrl(id);
    }

    /**
     * Discord's default picture for a user, {@code (id >> 22) % 6}, or the first for an ID too long
     * for 64 bits. The page falls back to it when the avatar fails to load.
     *
     * @param id a Discord user ID.
     */
    static String defaultAvatarUrl(String id) {
        long index;
        try {
            index = (Long.parseUnsignedLong(id) >>> 22) % 6;
        } catch (NumberFormatException e) {
            index = 0;
        }
        return "https://cdn.discordapp.com/embed/avatars/" + index + ".png";
    }
}
