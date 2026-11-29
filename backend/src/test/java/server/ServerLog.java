package server;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import java.util.List;
import org.slf4j.LoggerFactory;

/** What {@code SecretHitlerServer}, or another class of the server, logs while a test runs something. */
public final class ServerLog {
    private ServerLog() {
    }

    /** Runs {@code run}, and returns every line the server logged meanwhile. */
    public static List<ILoggingEvent> during(Runnable run) {
        return during(SecretHitlerServer.class, run);
    }

    /** Runs {@code run}, and returns every line {@code source}'s logger logged meanwhile. */
    public static List<ILoggingEvent> during(Class<?> source, Runnable run) {
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        Logger log = (Logger) LoggerFactory.getLogger(source);
        log.addAppender(appender);
        try {
            run.run();
        } finally {
            log.detachAppender(appender);
        }
        return appender.list;
    }
}
