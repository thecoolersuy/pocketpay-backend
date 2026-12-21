import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import bcrypt from 'bcryptjs';
import { Model, Types } from 'mongoose';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { User, UserDocument } from './entities/user.entity.js';

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) {}

  async create(createUserDto: CreateUserDto) {
    const email = createUserDto.email.trim().toLowerCase();
    const phoneNumber = createUserDto.phoneNumber.trim();
    const username = createUserDto.userName.trim().toLowerCase();
    const duplicateUser = await this.userModel.exists({
      $or: [{ email }, { phoneNumber }, { username }],
    });

    if (duplicateUser) {
      throw new BadRequestException(
        'Email, phone number, or username already exists',
      );
    }

    const newUser = new this.userModel({
      country: createUserDto.country,
      phoneNumber,
      firstName: createUserDto.firstName,
      lastName: createUserDto.lastName,
      username,
      email,
      pin: await bcrypt.hash(createUserDto.pin, 10),
      address: createUserDto.address,
      district: createUserDto.district,
      city: createUserDto.city,
      zipCode: createUserDto.zipCode,
    });

    let savedUser: UserDocument;
    try {
      savedUser = await newUser.save();
    } catch (error) {
      if (this.isDuplicateKeyError(error)) {
        throw new BadRequestException(
          'Email, phone number, or username already exists',
        );
      }
      throw error;
    }

    return this.userModel
      .findById(savedUser._id)
      .select('-pin')
      .orFail()
      .exec();
  }

  findAll() {
    return this.userModel.find().select('-pin').exec();
  }

  async findOne(id: string) {
    this.validateId(id);
    const user = await this.userModel
      .findById(id)
      .select('-pin')
      .exec();

    if (!user) {
      throw new NotFoundException(`User ${id} not found`);
    }

    return user;
  }

  async update(id: string, updateUserDto: UpdateUserDto) {
    this.validateId(id);

    const { userName, ...dtoFields } = updateUserDto;
    const updateFields: Partial<User> = { ...dtoFields };

    if (userName !== undefined) {
      updateFields.username = userName;
    }
    if (updateFields.username !== undefined) {
      updateFields.username = updateFields.username.trim().toLowerCase();
    }
    if (updateFields.email !== undefined) {
      updateFields.email = updateFields.email.trim().toLowerCase();
    }
    if (updateFields.phoneNumber !== undefined) {
      updateFields.phoneNumber = updateFields.phoneNumber.trim();
    }

    const duplicateConditions: Array<{
      email?: string;
      phoneNumber?: string;
      username?: string;
    }> = [];
    if (updateFields.email !== undefined) {
      duplicateConditions.push({ email: updateFields.email });
    }
    if (updateFields.phoneNumber !== undefined) {
      duplicateConditions.push({ phoneNumber: updateFields.phoneNumber });
    }
    if (updateFields.username !== undefined) {
      duplicateConditions.push({ username: updateFields.username });
    }

    if (duplicateConditions.length > 0) {
      const duplicateUser = await this.userModel
        .findOne({ _id: { $ne: id }, $or: duplicateConditions })
        .select('_id')
        .exec();

      if (duplicateUser) {
        throw new BadRequestException(
          'Email, phone number, or username already exists',
        );
      }
    }

    let updatedUser: UserDocument | null;
    try {
      updatedUser = await this.userModel
        .findByIdAndUpdate(id, { $set: updateFields }, {
          new: true,
          runValidators: true,
        })
        .select('-pin')
        .exec();
    } catch (error) {
      if (this.isDuplicateKeyError(error)) {
        throw new BadRequestException(
          'Email, phone number, or username already exists',
        );
      }
      throw error;
    }

    if (!updatedUser) {
      throw new NotFoundException(`User ${id} not found`);
    }

    return updatedUser;
  }

  async remove(id: string) {
    this.validateId(id);
    const deletedUser = await this.userModel
      .findByIdAndDelete(id)
      .select('-pin')
      .exec();

    if (!deletedUser) {
      throw new NotFoundException(`User ${id} not found`);
    }

    return deletedUser;
  }

  private validateId(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid user ID');
    }
  }

  private isDuplicateKeyError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    );
  }
}
