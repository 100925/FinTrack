from sqlalchemy import (
    Column,
    Integer,
    BigInteger,
    String,
    Date,
    ForeignKey,
    UniqueConstraint,
)
from sqlalchemy.orm import declarative_base

Base = declarative_base()


class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)
    email = Column(String(254), unique=True, nullable=False)
    password = Column(String(255), nullable=False)


class Rule(Base):
    __tablename__ = "rules"
    id = Column(Integer, primary_key=True)
    owner = Column(ForeignKey("users.id"), nullable=False, index=True)
    label = Column(String(100), nullable=False)
    category = Column(String(50), nullable=False)
    amount = Column(BigInteger, nullable=False)
    due = Column(Date, nullable=False)
    anchor = Column(Integer, nullable=False)


class Entry(Base):
    __tablename__ = "entries"
    __table_args__ = (UniqueConstraint("occurrence", "day"),)
    id = Column(Integer, primary_key=True)
    owner = Column(ForeignKey("users.id"), nullable=False, index=True)
    day = Column(Date, nullable=False)
    kind = Column(String(10), nullable=False)
    category = Column(String(50), nullable=False)
    label = Column(String(100), nullable=False)
    amount = Column(BigInteger, nullable=False)
    occurrence = Column(Integer)


class Budget(Base):
    __tablename__ = "budgets"
    __table_args__ = (UniqueConstraint("owner", "month", "category"),)
    id = Column(Integer, primary_key=True)
    owner = Column(ForeignKey("users.id"), nullable=False, index=True)
    month = Column(String(7), nullable=False)
    category = Column(String(50), nullable=False)
    amount = Column(BigInteger, nullable=False)


class Goal(Base):
    __tablename__ = "goals"
    id = Column(Integer, primary_key=True)
    owner = Column(ForeignKey("users.id"), nullable=False, index=True)
    label = Column(String(100), nullable=False)
    amount = Column(BigInteger, nullable=False)
    saved = Column(BigInteger, nullable=False, default=0)
