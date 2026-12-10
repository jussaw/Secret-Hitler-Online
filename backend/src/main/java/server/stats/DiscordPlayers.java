package server.stats;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.javalin.http.Context;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import server.accounts.Account;
import server.accounts.AuthRoutes;
import server.accounts.DiscordAccount;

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
     * The signed-in answer: every player whose account has Discord details ({@code DiscordAccount.of}).
     *
     * @throws RuntimeException if a database read fails.
     */
    String body() {
        List<Map<String, Object>> players = new ArrayList<>();
        for (GameStore.PlayerRow row : store.players()) {
            DiscordAccount discord = DiscordAccount.of(account.apply(row.accountId()));
            if (discord == null) {
                continue;
            }
            Map<String, Object> player = new LinkedHashMap<>();
            player.put("number", row.number());
            player.putAll(discord.toJson());
            players.add(player);
        }
        try {
            return JSON.writeValueAsString(Map.of("players", players));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Could not write the Discord players.", e);
        }
    }
}
