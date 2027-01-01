package org.acme.ball.config;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.CallableStatement;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import org.hibernate.boot.model.TypeContributions;
import org.hibernate.community.dialect.SQLiteDialect;
import org.hibernate.community.dialect.identity.SQLiteIdentityColumnSupport;
import org.hibernate.dialect.identity.IdentityColumnSupport;
import org.hibernate.service.ServiceRegistry;
import org.hibernate.type.descriptor.ValueBinder;
import org.hibernate.type.descriptor.ValueExtractor;
import org.hibernate.type.descriptor.WrapperOptions;
import org.hibernate.type.descriptor.java.JavaType;
import org.hibernate.type.descriptor.jdbc.BasicBinder;
import org.hibernate.type.descriptor.jdbc.BasicExtractor;
import org.hibernate.type.descriptor.jdbc.DecimalJdbcType;

/**
 * Hibernate's community SQLite dialect with two fixes for this app (set in application.properties):
 * <ul>
 *   <li><b>Ids:</b> identity columns are declared {@code integer} (with {@code primary key (id)} they
 *   become SQLite's rowid, so the database assigns them). The stock dialect sometimes writes the
 *   column without any type, which leaves the id {@code NULL}.</li>
 *   <li><b>Money:</b> {@code BigDecimal} columns are stored as text ({@code "28.00"}). SQLite's numeric
 *   affinity would turn them into integers or floating-point numbers and lose the scale; text keeps
 *   every amount exact. They are written and read with (at least) two decimals, like the former
 *   {@code numeric(10,2)} columns. All sums of money are computed in Java, never in SQL.</li>
 * </ul>
 */
public class BallSQLiteDialect extends SQLiteDialect {

    private static final IdentityColumnSupport IDENTITY = new SQLiteIdentityColumnSupport() {
        @Override
        public boolean hasDataTypeInIdentityColumn() {
            return true;
        }

        @Override
        public String getIdentityColumnString(int type) {
            return "";
        }
    };

    @Override
    protected String columnType(int sqlTypeCode) {
        return switch (sqlTypeCode) {
            case Types.BIGINT -> "integer";
            case Types.NUMERIC, Types.DECIMAL -> "text";
            default -> super.columnType(sqlTypeCode);
        };
    }

    @Override
    public IdentityColumnSupport getIdentityColumnSupport() {
        return IDENTITY;
    }

    @Override
    public void contributeTypes(TypeContributions typeContributions, ServiceRegistry serviceRegistry) {
        super.contributeTypes(typeContributions, serviceRegistry);
        var registry = typeContributions.getTypeConfiguration().getJdbcTypeRegistry();
        registry.addDescriptor(Types.NUMERIC, MoneyAsText.INSTANCE);
        registry.addDescriptor(Types.DECIMAL, MoneyAsText.INSTANCE);
    }

    /** Euro amounts with at least two decimals ({@code 0} → {@code 0.00}); never rounds. */
    static BigDecimal euros(BigDecimal value) {
        return value == null || value.scale() >= 2 ? value : value.setScale(2, RoundingMode.UNNECESSARY);
    }

    /** {@code BigDecimal} stored as its exact decimal text. */
    static final class MoneyAsText extends DecimalJdbcType {

        static final MoneyAsText INSTANCE = new MoneyAsText();

        @Override
        public <X> ValueBinder<X> getBinder(JavaType<X> javaType) {
            return new BasicBinder<>(javaType, this) {
                private String text(X value, WrapperOptions options) {
                    return euros(javaType.unwrap(value, BigDecimal.class, options)).toPlainString();
                }

                @Override
                protected void doBind(PreparedStatement st, X value, int index, WrapperOptions options)
                    throws SQLException {
                    st.setString(index, text(value, options));
                }

                @Override
                protected void doBind(CallableStatement st, X value, String name, WrapperOptions options)
                    throws SQLException {
                    st.setString(name, text(value, options));
                }
            };
        }

        @Override
        public <X> ValueExtractor<X> getExtractor(JavaType<X> javaType) {
            return new BasicExtractor<>(javaType, this) {
                private X wrap(String text, WrapperOptions options) {
                    return javaType.wrap(text == null ? null : euros(new BigDecimal(text.trim())), options);
                }

                @Override
                protected X doExtract(ResultSet rs, int position, WrapperOptions options) throws SQLException {
                    return wrap(rs.getString(position), options);
                }

                @Override
                protected X doExtract(CallableStatement statement, int index, WrapperOptions options)
                    throws SQLException {
                    return wrap(statement.getString(index), options);
                }

                @Override
                protected X doExtract(CallableStatement statement, String name, WrapperOptions options)
                    throws SQLException {
                    return wrap(statement.getString(name), options);
                }
            };
        }
    }
}
